package orchestrator

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	wfmodels "github.com/kandev/kandev/internal/workflow/models"
)

// Let accepted entries finish before the fixture closes its database.
func (s *Service) waitForWorkflowEntries() {
	s.workflowEntryOwner().workers.Wait()
}

func TestWorkflowEntryShutdownAndRestart(t *testing.T) {
	svc := newRestartableOrchestrator(t)
	require.NoError(t, svc.Start(t.Context()))
	t.Cleanup(func() { _ = svc.Stop() })
	type key struct{}
	request, cancel := context.WithCancel(context.WithValue(t.Context(), key{}, "caller"))
	cancel()
	started := make(chan context.Context, 1)
	finished := make(chan struct{})
	require.True(t, svc.launchWorkflowEntry(request, func(ctx context.Context) {
		started <- ctx
		<-ctx.Done()
		close(finished)
	}))
	var previous context.Context
	select {
	case previous = <-started:
	case <-time.After(3 * time.Second):
		t.Fatal("entry did not start")
	}
	require.NoError(t, previous.Err())
	require.Equal(t, "caller", previous.Value(key{}))
	require.NoError(t, svc.Stop())
	select {
	case <-finished:
	default:
		t.Fatal("service stopped before entry finished")
	}
	require.False(t, svc.launchWorkflowEntry(t.Context(), func(context.Context) {}))
	require.NoError(t, svc.Start(t.Context()))
	require.False(t, svc.launchWorkflowEntry(previous, func(context.Context) {}), "a previous entry cannot start a replacement after restart")
	completed := make(chan struct{})
	require.True(t, svc.launchWorkflowEntry(t.Context(), func(ctx context.Context) {
		if ctx.Err() == nil {
			close(completed)
		}
	}))
	waitForOnEnter(t, completed)
}

func TestWorkflowEntryShutdownReleasesWaitingProfileDispatch(t *testing.T) {
	repo := setupTestRepo(t)
	seedSession(t, repo, "task", "session", "review")
	svc := createTestService(repo, newMockStepGetter(), newMockTaskRepo())
	t.Cleanup(svc.waitForWorkflowEntries)
	session, err := repo.GetTaskSession(t.Context(), "session")
	require.NoError(t, err)
	step := &wfmodels.WorkflowStep{ID: "review", WorkflowID: "wf1", Prompt: "Review the result"}
	guard, release := svc.acquireCancelInFlightGuard(session.ID)
	guard.Lock()
	defer release()
	defer guard.Unlock()
	delivered := make(chan bool, 1)
	svc.launchAfterOnEnterDispatchWithCompletion(t.Context(), session.TaskID, session, step, "", false, false, true, func(ok bool) { delivered <- ok })
	waitForCancelInFlightMutexWaiters(t, guard, 1)
	svc.workflowEntryOwner().close()
	select {
	case ok := <-delivered:
		require.False(t, ok)
	case <-time.After(3 * time.Second):
		t.Fatal("shutdown waited for the session lock")
	}
	waitForCancelInFlightMutexWaiters(t, guard, 0)
}
