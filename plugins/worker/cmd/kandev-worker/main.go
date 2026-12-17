package main

import (
	"bufio"
	"context"
	"flag"
	"fmt"
	"github.com/kdlbs/kandev/plugins/worker/internal/connector"
	"github.com/kdlbs/kandev/plugins/worker/internal/native"
	"log"
	"math/rand/v2"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"github.com/gorilla/websocket"
	"github.com/kdlbs/kandev/plugins/worker/internal/supervisor"
	"github.com/kdlbs/kandev/plugins/worker/internal/worker"
	"golang.org/x/term"
)

func main() {
	if filepath.Base(os.Args[0]) == "git-remote-kandev" {
		if len(os.Args) != 3 || connector.RemoteHTTP(os.Args[1], os.Args[2]) != nil {
			os.Exit(1)
		}
		return
	}
	syscall.Umask(0077)
	if len(os.Args) < 2 {
		log.Fatal("expected register, run or confirm-stop")
	}
	if os.Geteuid() == 0 {
		log.Fatal("use an unprivileged worker account")
	}
	if os.Args[1] == "supervise" {
		if err := supervisor.Run(); err != nil {
			log.Fatal(err)
		}
		return
	}
	home, e := os.UserHomeDir()
	if e != nil {
		log.Fatal(e)
	}
	f := flag.NewFlagSet(os.Args[1], flag.ExitOnError)
	dir := f.String("dir", filepath.Join(home, ".kandev-worker"), "private state directory")
	origin := f.String("server", "", "HTTPS relay origin")
	attempt := f.String("attempt", "", "worker login attempt")
	pairing := f.String("pairing", "", "pairing reference")
	name := f.String("name", "", "device name")
	f.Parse(os.Args[2:])
	*dir, e = filepath.Abs(*dir)
	if e != nil {
		log.Fatal(e)
	}
	if e = os.MkdirAll(*dir, 0700); e != nil {
		log.Fatal(e)
	}
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()
	switch os.Args[1] {
	case "login":
		if err := native.Login(*dir, *attempt); err != nil {
			log.Fatal(err)
		}
		fmt.Println("Return to Kandev to verify the login.")
	case "pair":
		if err := worker.Pair(ctx, *dir, *origin, *name, *pairing, websocket.DefaultDialer, os.Stdout); err != nil {
			log.Fatal(err)
		}
	case "confirm-stop":
		if err := worker.ConfirmStop(*dir, os.Stdin, os.Stdout); err != nil {
			log.Fatal(err)
		}
	case "approve-gitlab":
		if err := connector.New(*dir).Approve(ctx); err != nil {
			log.Fatal(err)
		}
		fmt.Println("GitLab policy approved")
	case "register":
		var token string
		if term.IsTerminal(0) {
			fmt.Fprint(os.Stderr, "Invitation: ")
			b, err := term.ReadPassword(0)
			if err != nil {
				log.Fatal(err)
			}
			token = string(b)
		} else {
			token, _ = bufio.NewReader(os.Stdin).ReadString('\n')
		}
		id, err := worker.Register(ctx, *dir, *origin, *name, strings.TrimSpace(token), websocket.DefaultDialer)
		if err != nil {
			log.Fatal(err)
		}
		fmt.Println(id)
	case "run":
		if _, err := os.Stat("/usr/bin/bwrap"); err != nil {
			log.Fatal("install bubblewrap before running a worker")
		}

		d, err := worker.Load(*dir)
		if err != nil {
			log.Fatal(err)
		}
		lock, e := os.Open(filepath.Join(*dir, "device.json"))
		if e != nil || syscall.Flock(int(lock.Fd()), syscall.LOCK_EX|syscall.LOCK_NB) != nil {
			log.Fatal("already running")
		}
		defer lock.Close()
		exe, err := os.Executable()
		if err != nil {
			log.Fatal(err)
		}
		handler := worker.NewHandler(*dir, exe)
		for ctx.Err() == nil {
			log.Print("connecting worker ", d.ID)
			if err := d.Serve(ctx, handler, websocket.DefaultDialer); err != nil && ctx.Err() == nil {
				log.Print("worker disconnected, retrying: ", err)
			}
			select {
			case <-ctx.Done():
				return
			case <-time.After(time.Second * time.Duration(2+rand.IntN(5))):
			}
		}
	default:
		log.Fatal("unknown command")
	}
}
