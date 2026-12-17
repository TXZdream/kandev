package execution

import (
	"os"
	"strings"
	"testing"
	"time"

	"github.com/kdlbs/kandev/plugins/worker/internal/supervisor"
	"github.com/kdlbs/kandev/plugins/worker/internal/wire"
)

func TestExpiry(t *testing.T) {
	now := time.Now()
	if !supervisor.Expired(now.Add(-121*time.Second), now) || supervisor.Expired(now.Add(-119*time.Second), now) {
		t.Fatal("execution grace boundary")
	}
}

func TestStagingRejectsTamperingAndLateStart(t *testing.T) {
	dir := t.TempDir() + "/allocation"
	job := wire.Request{Nonce: "nonce", Port: 8765, SHA: wire.Sum([]byte("expected"))}
	if e := supervisor.Start(t.Context(), dir, "unused", job, strings.NewReader("wrong")); e != supervisor.Err {
		t.Fatal(e)
	}
	if e := supervisor.Stop(dir); e != nil {
		t.Fatal(e)
	}
	if e := supervisor.Start(t.Context(), dir, "unused", job, strings.NewReader("expected")); e != supervisor.Err {
		t.Fatal("late launch")
	}
}

func TestAllocationJournal(t *testing.T) {
	dir := t.TempDir() + "/allocation"
	job := wire.Request{Identity: wire.Identity{Generation: 2, Digest: "digest"}, Nonce: "secret", Port: 8765, SHA: wire.Sum([]byte("helper"))}
	if e := supervisor.Start(t.Context(), dir, dir+"/missing", job, strings.NewReader("helper")); e == nil {
		t.Fatal("unexpected launch")
	}
	if !supervisor.Matches(dir, job.Identity) {
		t.Fatal("missing operation")
	}
	b, e := os.ReadFile(dir + "/identity")
	if e != nil || strings.Contains(string(b), "secret") {
		t.Fatal("unsafe journal")
	}
	job.Generation++
	if supervisor.Matches(dir, job.Identity) {
		t.Fatal("accepted stale generation")
	}
}
