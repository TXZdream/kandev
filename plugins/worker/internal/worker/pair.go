package worker

import (
	"context"
	"crypto/ed25519"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"

	"github.com/gorilla/websocket"
	"github.com/kdlbs/kandev/plugins/worker/internal/wire"
)

var errPending = errors.New("waiting for approval")

func report(origin string) wire.Hello {
	if !strings.HasSuffix(origin, wire.ManagedPrefix) {
		return wire.Hello{}
	}
	var tools []string
	for _, name := range []string{"codex", "claude", "gemini", "opencode", "agy"} {
		if _, e := exec.LookPath(name); e == nil {
			tools = append(tools, name)
		}
	}
	return wire.Hello{Version: "0.4.0", Tools: strings.Join(tools, " ")}
}

func pendingKey(dir string) (ed25519.PrivateKey, error) {
	path := filepath.Join(dir, "pair.key")
	_, key, e := ed25519.GenerateKey(nil)
	if e != nil {
		return nil, e
	}
	f, e := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
	if os.IsExist(e) {
		b, e := os.ReadFile(path)
		if e != nil || len(b) != 64 {
			return nil, errors.New("invalid pending key")
		}
		return b, nil
	}
	if e != nil {
		return nil, e
	}
	defer f.Close()
	if _, e = f.Write(key); e != nil {
		return nil, e
	}
	return key, f.Sync()
}

// Pair retains a pending identity so a dropped approval reply can be recovered.
func Pair(ctx context.Context, dir, origin, name, invite string, dialer *websocket.Dialer, out io.Writer) error {
	if !wire.ValidOrigin(origin) || len(invite) != 64 {
		return errors.New("invalid installation link")
	}
	path := filepath.Join(dir, "device.json")
	if _, e := os.Lstat(path); !os.IsNotExist(e) {
		return errors.New("device already paired")
	}
	key, e := pendingKey(dir)
	if e != nil {
		return e
	}
	d := Device{Private: key, Origin: origin + wire.ManagedPrefix}
	fmt.Fprintln(out, "Confirm this fingerprint in Kandev:", wire.Sum(key.Public().(ed25519.PublicKey)))
	ctx, cancel := context.WithTimeout(ctx, 10*time.Minute)
	defer cancel()
	for {
		ws, e := d.dial(ctx, wire.Hello{Name: name, Invite: invite}, dialer)
		if errors.Is(e, errPending) {
			select {
			case <-ctx.Done():
				return ctx.Err()
			case <-time.After(2 * time.Second):
				continue
			}
		}
		if e != nil {
			return errors.New("pairing unavailable, check connection or request another invitation")
		}
		ws.Close()
		break
	}
	tmp, e := os.CreateTemp(dir, ".device-")
	if e != nil {
		return e
	}
	defer os.Remove(tmp.Name())
	e = json.NewEncoder(tmp).Encode(d)
	if e == nil {
		e = tmp.Sync()
	}
	tmp.Close()
	if e != nil {
		return e
	}
	if e = os.Link(tmp.Name(), path); e != nil {
		return e
	}
	os.Remove(filepath.Join(dir, "pair.key"))
	fmt.Fprintln(out, "Paired with Kandev")
	return nil
}
