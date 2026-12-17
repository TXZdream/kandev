package lifecycle

import (
	"slices"
	"testing"

	"github.com/kandev/kandev/internal/agent/agents"
)

func TestWorkerNativeAuthAntigravity(t *testing.T) {
	a := agents.NewAntigravityACP()
	args := a.Runtime().Cmd.Args()
	policy, _, start, resume, err := workerAntigravityCommand(a, args, append(slices.Clone(args), "--resume"))
	expected := []string{"agy", "acp", "--process-per-session"}
	if err != nil || policy == nil || !slices.Equal(start, expected) || !slices.Equal(resume, append(expected, "--resume")) {
		t.Fatalf("unexpected command: %v %v %v", start, resume, err)
	}
	if _, _, _, _, err := workerAntigravityCommand(a, []string{"other"}, nil); err == nil {
		t.Fatal("accepted unknown command")
	}
}
