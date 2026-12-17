package supervisor

import (
	"bufio"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/kdlbs/kandev/plugins/worker/internal/connector"
	"io"
	"net"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/kdlbs/kandev/plugins/worker/internal/native"
	"github.com/kdlbs/kandev/plugins/worker/internal/wire"
)

var Err = errors.New("runtime unavailable")

func Expired(last, now time.Time) bool { return now.Sub(last) >= 120*time.Second }
func exists(path string) bool          { _, e := os.Stat(path); return e == nil }
func stopped(dir string) bool          { return exists(dir + "/stop") }
func Renew(dir string) error {
	if stopped(dir) {
		return Err
	}
	now := time.Now()
	st, e := os.Stat(dir + "/heartbeat")
	if e != nil || Expired(st.ModTime(), now) {
		return Err
	}
	return os.Chtimes(dir+"/heartbeat", now, now)
}

func locked(dir string) (bool, error) {
	return lockedFile(dir + "/lock")
}
func lockedFile(path string) (bool, error) {
	f, e := os.Open(path)
	if os.IsNotExist(e) {
		return false, nil
	}
	if e != nil {
		return false, e
	}
	defer f.Close()
	e = syscall.Flock(int(f.Fd()), syscall.LOCK_EX|syscall.LOCK_NB)
	if errors.Is(e, syscall.EWOULDBLOCK) {
		return true, nil
	}
	return false, e
}

func Terminated(dir string) bool {
	busy, e := locked(dir)
	return e == nil && !busy && exists(dir+"/info")
}

func Stop(dir string) error {
	if e := os.MkdirAll(dir, 0700); e != nil {
		return e
	}
	if e := os.WriteFile(dir+"/stop", nil, 0600); e != nil {
		return e
	}
	for range 100 {
		busy, e := locked(dir)
		if e != nil {
			return e
		}
		if !busy {
			// Release the staged binary only after the lifetime lock is free.
			if err := os.Remove(filepath.Join(dir, "agentctl")); err != nil && !os.IsNotExist(err) {
				return err
			}
			return nil
		}
		time.Sleep(50 * time.Millisecond)
	}
	return Err
}

// Matches fences callbacks against the identity recorded before bootstrap.
func Matches(dir string, id wire.Identity) bool {
	data, e := os.ReadFile(filepath.Join(dir, "identity"))
	var saved wire.Identity
	return e == nil && json.Unmarshal(data, &saved) == nil && saved == id
}

func Start(ctx context.Context, dir, exe string, a wire.Request, src io.Reader) error {
	if e := os.Mkdir(dir, 0700); e != nil {
		if os.IsExist(e) && Matches(dir, a.Identity) && Running(dir, a.Port) {
			return nil
		}
		return Err
	}
	if a.Nonce == "" || a.Port == 0 || a.Port > 65535 {
		return Err
	}
	identity, _ := json.Marshal(a.Identity)
	if e := os.WriteFile(dir+"/identity.tmp", identity, 0600); e != nil {
		return e
	}
	if e := os.Rename(dir+"/identity.tmp", dir+"/identity"); e != nil {
		return e
	}
	if e := stage(dir, a, src); e != nil {
		return e
	}
	f, e := os.OpenFile(dir+"/lock", os.O_CREATE|os.O_RDWR, 0600)
	if e != nil {
		return e
	}
	defer f.Close()
	if syscall.Flock(int(f.Fd()), syscall.LOCK_EX|syscall.LOCK_NB) != nil || stopped(dir) {
		return Err
	}
	child := exec.Command(exe, "supervise")
	child.Dir = dir
	child.ExtraFiles = []*os.File{f}
	child.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
	data, _ := json.Marshal(a)
	child.Stdin = bytes.NewReader(data)
	if e = child.Start(); e != nil {
		return e
	}
	f.Close()
	done := make(chan error, 1)
	go func() { done <- child.Wait() }()
	timer := time.NewTimer(20 * time.Second)
	defer timer.Stop()
	for {
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-timer.C:
			return Err
		case <-done:
			return Err
		case <-time.After(100 * time.Millisecond):
			if Running(dir, a.Port) {
				return nil
			}
		}
	}
}

func stage(dir string, a wire.Request, src io.Reader) error {
	f, e := os.OpenFile(dir+"/agentctl", os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0500)
	if e != nil {
		return e
	}
	sum := sha256.New()
	n, e := io.Copy(io.MultiWriter(f, sum), io.LimitReader(src, wire.Limit+1))
	if closeErr := f.Close(); e != nil || closeErr != nil || n > wire.Limit || n == 0 || hex.EncodeToString(sum.Sum(nil)) != a.SHA {
		return Err
	}
	if e = os.Mkdir(dir+"/workspace", 0700); e != nil {
		return e
	}
	if e = os.WriteFile(dir+"/control", []byte(fmt.Sprint(a.Port)), 0600); e != nil {
		return e
	}
	return os.WriteFile(dir+"/heartbeat", nil, 0600)
}

// Run owns the lifetime lock inherited from Start. Its PID namespace dies with the supervisor.
func Run() error {
	lock := os.NewFile(3, "lock")
	if lock == nil {
		return Err
	}
	defer lock.Close()
	var a wire.Request
	if json.NewDecoder(os.Stdin).Decode(&a) != nil || stopped(".") {
		return Err
	}
	dir, e := os.Getwd()
	if e != nil || filepath.Base(dir) != a.Handle {
		return Err
	}
	info, e := os.OpenFile("info", os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if e != nil {
		return e
	}
	defer info.Close()
	args := []string{"--unshare-all", "--share-net", "--die-with-parent", "--new-session", "--as-pid-1", "--info-fd", "3",
		"--ro-bind", "/usr", "/usr", "--symlink", "usr/bin", "/bin", "--symlink", "usr/lib", "/lib", "--symlink", "usr/lib64", "/lib64",
		"--proc", "/proc", "--dev", "/dev", "--tmpfs", "/tmp", "--dir", "/home/worker",
		"--ro-bind", dir + "/agentctl", "/agentctl", "--bind", dir + "/workspace", "/workspace", "--chdir", "/workspace"}
	for _, f := range []string{"/etc/resolv.conf", "/etc/hosts", "/etc/ssl/certs", "/etc/passwd", "/etc/group", "/etc/nsswitch.conf"} {
		if exists(f) {
			args = append(args, "--ro-bind", f, f)
		}
	}
	extra, err := native.Mount(filepath.Dir(dir), a.Native)
	if err != nil {
		return err
	}
	args = append(args, extra...)
	if a.GitLab != nil {
		exe, err := os.Executable()
		if err != nil {
			return Err
		}
		closeBridge, err := connector.New(filepath.Dir(dir)).StartBridge(*a.GitLab, func() bool {
			connected, err := lockedFile(filepath.Join(filepath.Dir(dir), "connected"))
			return err == nil && connected && !stopped(dir)
		})
		if err != nil {
			return Err
		}
		defer closeBridge()
		args = append(args, "--dir", "/git-tools", "--ro-bind", exe, "/git-tools/git-remote-kandev", "--ro-bind", dir+"/bridge", "/worker-bridge", "--ro-bind", dir+"/bridge/config", "/etc/gitconfig", "--setenv", "PATH", "/git-tools:/usr/local/bin:/usr/bin:/bin", "--setenv", "GITLAB_HOST", a.GitLab.Origin)
	}
	if a.Native != nil {
		args = append(args, "--setenv", "PATH", "/native-bin:/git-tools:/usr/local/bin:/usr/bin:/bin")
	}
	args = append(args, "--", "/agentctl", "-port", fmt.Sprint(a.Port))
	cmd := exec.Command("/usr/bin/bwrap", args...)
	cmd.Env = []string{"HOME=/home/worker", "PATH=/usr/local/bin:/usr/bin:/bin", "LANG=C.UTF-8", "AGENTCTL_LISTEN_HOST=127.0.0.1", "AGENTCTL_BOOTSTRAP_NONCE=" + a.Nonce}
	cmd.ExtraFiles = []*os.File{info}
	cmd.SysProcAttr = &syscall.SysProcAttr{Pdeathsig: syscall.SIGKILL}
	if e = cmd.Start(); e != nil {
		return e
	}
	done := make(chan error, 1)
	go func() { done <- cmd.Wait() }()
	for {
		select {
		case e := <-done:
			return e
		case <-time.After(500 * time.Millisecond):
			st, e := os.Stat("heartbeat")
			if e != nil || Expired(st.ModTime(), time.Now()) || stopped(".") {
				cmd.Process.Kill()
				<-done
				return nil
			}
		}
	}
}

func portFile(dir, name string) uint32 {
	b, _ := os.ReadFile(dir + "/" + name)
	p, _ := strconv.ParseUint(string(b), 10, 16)
	return uint32(p)
}

func Control(dir string) uint32 { return portFile(dir, "control") }
func Running(dir string, p uint32) bool {
	if p == 0 || stopped(dir) || (p != Control(dir) && p != portFile(dir, "instance")) {
		return false
	}
	return Owns(dir, p)
}

// Match the listening socket to the verified helper, including after daemon restarts.
func Owns(dir string, p uint32) bool {
	busy, e := locked(dir)
	if !busy || e != nil {
		return false
	}
	b, e := os.ReadFile(dir + "/info")
	var info struct {
		PID int `json:"child-pid"`
	}
	if e != nil || json.Unmarshal(b, &info) != nil || info.PID <= 0 {
		return false
	}
	root := fmt.Sprintf("/proc/%d", info.PID)
	exe, e := os.Stat(root + "/exe")
	file, err := os.Stat(dir + "/agentctl")
	if e != nil || err != nil || !os.SameFile(exe, file) {
		return false
	}
	f, e := os.Open("/proc/net/tcp")
	if e != nil {
		return false
	}
	defer f.Close()
	scan := bufio.NewScanner(f)
	want := fmt.Sprintf("0100007F:%04X", p)
	for scan.Scan() {
		fields := strings.Fields(scan.Text())
		if len(fields) < 10 || fields[1] != want || fields[3] != "0A" {
			continue
		}
		fds, _ := filepath.Glob(root + "/fd/*")
		for _, fd := range fds {
			link, _ := os.Readlink(fd)
			if link == "socket:["+fields[9]+"]" {
				return true
			}
		}
	}
	return false
}

func Dial(ctx context.Context, dir string, p uint32) (net.Conn, error) {
	if !Running(dir, p) {
		return nil, Err
	}
	conn, e := (&net.Dialer{Timeout: 5 * time.Second}).DialContext(ctx, "tcp", fmt.Sprintf("127.0.0.1:%d", p))
	if e != nil {
		return nil, e
	}
	if !Running(dir, p) {
		conn.Close()
		return nil, Err
	}
	return conn, nil
}
