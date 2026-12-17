package main

import (
	"context"
	"flag"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"github.com/kdlbs/kandev/plugins/worker/internal/relay"
	"github.com/kdlbs/kandev/plugins/worker/internal/wire"
)

func main() {
	syscall.Umask(0077)
	if len(os.Args) < 2 {
		log.Fatal("expected init, serve, invite, list or revoke")
	}
	cmd := os.Args[1]
	flags := flag.NewFlagSet(cmd, flag.ExitOnError)
	dir := flags.String("dir", "./relay-data", "private data directory")
	origin := flags.String("origin", "", "public HTTPS origin")
	listen := flags.String("listen", "127.0.0.1:9080", "HTTP behind a TLS proxy")
	workspace := flags.String("workspace", "", "workspace ID")
	flags.Parse(os.Args[2:])
	if e := os.MkdirAll(*dir, 0700); e != nil {
		log.Fatal(e)
	}
	socket := filepath.Join(*dir, "admin.sock")
	config := filepath.Join(*dir, "credential")
	switch cmd {
	case "init":
		if !wire.ValidOrigin(*origin) {
			log.Fatal("provide --origin https://relay.example.org")
		}
		f, e := os.OpenFile(config, os.O_EXCL|os.O_CREATE|os.O_WRONLY, 0600)
		if e != nil {
			log.Fatal(e)
		}
		if _, e = fmt.Fprint(f, *origin+"#"+wire.Random()); e != nil {
			log.Fatal(e)
		}
		if e = f.Close(); e != nil {
			log.Fatal(e)
		}
		fmt.Println("Copy the credential file into the plugin secret setting:", config)
	case "serve":
		if !strings.HasPrefix(*listen, "127.0.0.1:") {
			log.Fatal("use loopback behind a TLS proxy")
		}
		b, e := os.ReadFile(config)
		if e != nil {
			log.Fatal(e)
		}
		base, key, _ := strings.Cut(string(b), "#")
		r, e := relay.Open(*dir)
		if e != nil {
			log.Fatal(e)
		}
		defer r.Close()
		if e = r.Configure(base, key); e != nil {
			log.Fatal(e)
		}
		lock, e := os.Open(config)
		if e != nil || syscall.Flock(int(lock.Fd()), syscall.LOCK_EX|syscall.LOCK_NB) != nil {
			log.Fatal("already serving")
		}
		defer lock.Close()
		os.Remove(socket)
		l, e := net.Listen("unix", socket)
		if e != nil {
			log.Fatal(e)
		}
		go func() { log.Fatal(http.Serve(l, http.HandlerFunc(r.Admin))) }()
		srv := http.Server{Addr: *listen, Handler: r, ReadHeaderTimeout: 10 * time.Second}
		log.Fatal(srv.ListenAndServe())
	case "bind", "invite", "list", "revoke", "challenge", "confirm":
		var receipt []byte
		var e error
		if cmd == "confirm" {
			receipt, e = io.ReadAll(io.LimitReader(os.Stdin, 4096))
			if e != nil {
				log.Fatal(e)
			}
		}
		c := http.Client{Timeout: 15 * time.Second, Transport: &http.Transport{DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
			return (&net.Dialer{}).DialContext(ctx, "unix", socket)
		}}}
		resp, e := c.PostForm("http://admin/"+cmd, url.Values{"receipt": {string(receipt)}, "workspace": {*workspace}, "id": {flags.Arg(0)}})
		if e != nil {
			log.Fatal(e)
		}
		defer resp.Body.Close()
		if resp.StatusCode != 200 {
			log.Fatal(resp.Status)
		}
		io.Copy(os.Stdout, resp.Body)
	default:
		log.Fatal("unknown command")
	}
}
