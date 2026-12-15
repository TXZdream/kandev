package orchestrator

import (
	"context"
	"encoding/json"
	"sync/atomic"
	"testing"
	"time"

	"github.com/kandev/kandev/internal/events"
	"github.com/kandev/kandev/internal/events/bus"
	"github.com/kandev/kandev/internal/task/models"
	sqliterepo "github.com/kandev/kandev/internal/task/repository/sqlite"
	wfmodels "github.com/kandev/kandev/internal/workflow/models"
)

const (
	liveTaskID    = "task-live"
	liveSessionID = "session-live"
	liveStepID    = "step-live"
	liveChangeID  = "change-live"
	liveModel     = "gpt-5.6-luna"
)

type liveChangeFixture struct {
	svc       *Service
	agent     *mockAgentManager
	effective chan string
}

func newLiveChangeFixture(t *testing.T, state models.TaskSessionState, ready *atomic.Bool) liveChangeFixture {
	t.Helper()
	repo := setupTestRepo(t)
	seedLiveChangeSession(t, repo, state)

	stepGetter := newMockStepGetter()
	stepGetter.steps[liveStepID] = configureSessionStep(liveStepID, "codex", "set", liveModel, nil)
	agent := &mockAgentManager{
		setSessionModelSupported: true,
		isAgentReadyFn:           func(context.Context, string) bool { return ready.Load() },
	}
	svc := createTestServiceWithAgent(repo, stepGetter, newMockTaskRepo(), agent)

	eventBus := bus.NewMemoryEventBus(testLogger())
	t.Cleanup(eventBus.Close)
	effective := make(chan string, 4)
	if _, err := eventBus.Subscribe(events.WorkspaceChangeEffective, func(_ context.Context, event *bus.Event) error {
		if data, ok := event.Data.(map[string]interface{}); ok {
			id, _ := data["change_id"].(string)
			effective <- id
		}
		return nil
	}); err != nil {
		t.Fatal(err)
	}
	svc.eventBus = eventBus
	return liveChangeFixture{svc: svc, agent: agent, effective: effective}
}

func seedLiveChangeSession(t *testing.T, repo *sqliterepo.Repository, state models.TaskSessionState) {
	t.Helper()
	ctx := context.Background()
	seedSession(t, repo, liveTaskID, liveSessionID, liveStepID)
	if err := repo.SetSessionMetadataKey(ctx, liveSessionID, models.SessionMetaKeyOrigin, models.SessionOriginTaskInitial); err != nil {
		t.Fatalf("mark original session: %v", err)
	}
	session, err := repo.GetTaskSession(ctx, liveSessionID)
	if err != nil {
		t.Fatalf("load session: %v", err)
	}
	session.AgentProfileSnapshot = map[string]interface{}{"agent_name": "codex"}
	session.State = state
	if err := repo.UpdateTaskSession(ctx, session); err != nil {
		t.Fatalf("update session: %v", err)
	}
}

func liveStepUpdateEvent(t *testing.T) *bus.Event {
	t.Helper()
	before, err := json.Marshal(&wfmodels.WorkflowStep{ID: liveStepID})
	if err != nil {
		t.Fatal(err)
	}
	after, err := json.Marshal(configureSessionStep(liveStepID, "codex", "set", liveModel, nil))
	if err != nil {
		t.Fatal(err)
	}
	change := &wfmodels.WorkspaceChange{
		ID: liveChangeID, WorkspaceID: "ws1", Kind: wfmodels.ChangeKindStepUpdate,
		ResourceID: liveStepID, Before: before, After: after, Applying: true,
	}
	return bus.NewEvent(events.WorkspaceChangeApplied, "test",
		map[string]interface{}{"workspace_id": "ws1", "change": change})
}

func expectEffective(t *testing.T, effective <-chan string) {
	t.Helper()
	select {
	case id := <-effective:
		if id != liveChangeID {
			t.Fatalf("effective change = %q, want %q", id, liveChangeID)
		}
	case <-time.After(2 * time.Second):
		t.Fatal("workspace.change.effective was not published")
	}
}

func TestLiveChangeAppliesStepSettingsToIdleSession(t *testing.T) {
	var ready atomic.Bool
	ready.Store(true)
	f := newLiveChangeFixture(t, models.TaskSessionStateWaitingForInput, &ready)

	if err := f.svc.handleLiveChangeEvent(context.Background(), liveStepUpdateEvent(t)); err != nil {
		t.Fatal(err)
	}

	if len(f.agent.setSessionModelCalls) != 1 || f.agent.setSessionModelCalls[0].ModelID != liveModel {
		t.Fatalf("model calls = %#v, want one switch to %s", f.agent.setSessionModelCalls, liveModel)
	}
	expectEffective(t, f.effective)
}

func TestLiveChangeWaitsForRunningSessionTurnBoundary(t *testing.T) {
	var ready atomic.Bool
	f := newLiveChangeFixture(t, models.TaskSessionStateRunning, &ready)
	ctx := context.Background()

	if err := f.svc.handleLiveChangeEvent(ctx, liveStepUpdateEvent(t)); err != nil {
		t.Fatal(err)
	}
	if len(f.agent.setSessionModelCalls) != 0 {
		t.Fatalf("mid-turn session was switched live: %#v", f.agent.setSessionModelCalls)
	}
	if _, waiting := f.svc.liveChanges.waiting[liveChangeID]; !waiting {
		t.Fatal("change does not wait for the running session")
	}

	ready.Store(true)
	f.svc.applyWaitingLiveChanges(ctx, liveTaskID, liveSessionID)

	if len(f.agent.setSessionModelCalls) != 1 || f.agent.setSessionModelCalls[0].ModelID != liveModel {
		t.Fatalf("model calls = %#v, want one switch at the turn boundary", f.agent.setSessionModelCalls)
	}
	expectEffective(t, f.effective)
	if len(f.svc.liveChanges.waiting) != 0 || len(f.svc.liveChanges.bySession) != 0 {
		t.Fatal("tracker kept state after the change took effect")
	}
}

type unavailableStepTasks struct{ sessionExecutorStore }

func (unavailableStepTasks) ListTasksByWorkflowStep(context.Context, string) ([]*models.Task, error) {
	return nil, context.Canceled
}

func TestLiveChangeFailuresNeverAnnounceEffective(t *testing.T) {
	for _, mode := range []string{"missing-step", "list-error", "model", "turn-boundary"} {
		t.Run(mode, func(t *testing.T) {
			var ready atomic.Bool
			state := models.TaskSessionStateWaitingForInput
			if mode == "turn-boundary" {
				state = models.TaskSessionStateRunning
			} else {
				ready.Store(true)
			}
			f := newLiveChangeFixture(t, state, &ready)
			switch mode {
			case "list-error":
				f.svc.repo = unavailableStepTasks{f.svc.repo}
			case "missing-step":
				delete(f.svc.workflowStepGetter.(*mockStepGetter).steps, liveStepID)
			default:
				f.agent.setSessionModelErr = context.Canceled
			}
			failed := make(chan struct{}, 2)
			_, err := f.svc.eventBus.Subscribe(events.WorkspaceChangeApplyFailed, func(_ context.Context, event *bus.Event) error {
				if data, ok := event.Data.(map[string]interface{}); ok && data["change_id"] == liveChangeID && data["workspace_id"] == "ws1" {
					failed <- struct{}{}
				}
				return nil
			})
			if err != nil {
				t.Fatal(err)
			}
			ctx := context.Background()
			if err := f.svc.handleLiveChangeEvent(ctx, liveStepUpdateEvent(t)); err != nil {
				t.Fatal(err)
			}
			if mode == "turn-boundary" {
				ready.Store(true)
				f.svc.applyWaitingLiveChanges(ctx, liveTaskID, liveSessionID)
			}
			select {
			case <-f.effective:
				t.Fatal("reported effective after a failed application")
			case <-failed:
			case <-time.After(2 * time.Second):
				t.Fatal("missing failure event")
			}
			if mode == "turn-boundary" {
				f.agent.setSessionModelErr = nil
				f.svc.applyWaitingLiveChanges(ctx, liveTaskID, liveSessionID)
				expectEffective(t, f.effective)
			}
		})
	}
}

func TestLiveChangeAcknowledgesOnlyTheAttemptedSettings(t *testing.T) {
	var tracker liveChangeTracker
	tracker.wait("first", "ws", []string{"one", "two"})
	attempt := tracker.pending("one")
	tracker.wait("second", "ws", []string{"one"})
	if done := tracker.release("one", attempt); len(done) != 0 {
		t.Fatalf("premature acknowledgement: %v", done)
	}
	if done := tracker.release("two", tracker.pending("two")); len(done) != 1 || done["first"] != "ws" {
		t.Fatalf("first acknowledgement: %v", done)
	}
	if done := tracker.release("one", tracker.pending("one")); len(done) != 1 || done["second"] != "ws" {
		t.Fatalf("second acknowledgement: %v", done)
	}
}
