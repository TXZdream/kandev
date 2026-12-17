package native

import (
	"context"
	"github.com/kdlbs/kandev/plugins/worker/internal/wire"
	"os"
	"path/filepath"
	"testing"
)

func TestNativeAuthLifecycle(t *testing.T) {
	dir := t.TempDir()
	bin := t.TempDir()
	t.Setenv("PATH", bin+":/usr/bin:/bin")
	if err := os.WriteFile(filepath.Join(bin, "codex"), []byte("#!/bin/sh\nif [ \"$2\" = status ]; then test -f \"$HOME/.codex/proof\"; else mkdir -p \"$HOME/.codex\"; touch \"$HOME/.codex/proof\"; fi\n"), 0700); err != nil {
		t.Fatal(err)
	}
	m := New(dir)
	q := wire.Auth{Scope: wire.Random(), Agent: "codex", Action: "login", Attempt: wire.Random()}
	run := func(action, want string) wire.AuthState {
		q.Action = action
		s := m.Do(context.Background(), q)
		if s.State != want {
			t.Fatalf("%s: %s, want %s", action, s.State, want)
		}
		return s
	}
	run("status", "signed_out")
	run("login", "waiting")
	run("login", "waiting")
	if err := Login(dir, q.Attempt); err != nil {
		t.Fatal(err)
	}
	ready := run("status", "ready")
	if ready.Generation == "" {
		t.Fatal("no generation")
	}
	m = New(dir)
	run("status", "ready")
	prev := q.Scope
	q.Scope = wire.Random()
	run("status", "signed_out")
	q.Scope = prev
	q.Attempt = wire.Random()
	run("login", "waiting")
	run("cancel", "ready")
	if Login(dir, q.Attempt) == nil {
		t.Fatal("cancelled login")
	}
	q.Attempt = ready.Generation
	run("logout", "signed_out")
	run("status", "signed_out")
}

func TestDevicePrompt(t *testing.T) {
	p := new(devicePrompt)
	p.Write([]byte("sensitive output\n  ABCD-"))
	p.Write([]byte("1234\nprivate text"))
	if p.Code() != "ABCD-1234" || p.text != "" {
		t.Fatal("device prompt must only retain the verification code")
	}
}
