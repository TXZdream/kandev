package orchestrator

import (
	"context"
	"encoding/json"
	"sync"

	"go.uber.org/zap"

	"github.com/kandev/kandev/internal/events"
	"github.com/kandev/kandev/internal/events/bus"
	"github.com/kandev/kandev/internal/task/models"
	wfmodels "github.com/kandev/kandev/internal/workflow/models"
)

const liveChangeEventSource = "orchestrator-live-change"

// liveChangeTracker holds the sessions that were mid-turn when a step's
// session settings changed. Each gets the step's current settings at its next
// turn boundary; a change is effective once none of its sessions wait.
// Process-local: after a restart, launch applies the persisted settings.
type liveChangeTracker struct {
	mu sync.Mutex
	// waiting maps a change ID to its workspace and the sessions it waits for.
	waiting map[string]*liveChangeWait
	// bySession maps a session ID to the changes waiting for it.
	bySession map[string][]string
}

type liveChangeWait struct {
	workspaceID string
	sessions    map[string]struct{}
}

// wait registers sessions for a change and reports whether any were added.
func (t *liveChangeTracker) wait(changeID, workspaceID string, sessionIDs []string) bool {
	if len(sessionIDs) == 0 {
		return false
	}
	t.mu.Lock()
	defer t.mu.Unlock()
	if t.waiting == nil {
		t.waiting = map[string]*liveChangeWait{}
		t.bySession = map[string][]string{}
	}
	entry := &liveChangeWait{workspaceID: workspaceID, sessions: map[string]struct{}{}}
	for _, sessionID := range sessionIDs {
		entry.sessions[sessionID] = struct{}{}
		t.bySession[sessionID] = append(t.bySession[sessionID], changeID)
	}
	t.waiting[changeID] = entry
	return true
}

// release removes a session from every change waiting for it and returns
// whether it was waited on, plus the changes that no longer wait for anything
// (change ID to workspace ID).
func (t *liveChangeTracker) release(sessionID string) (bool, map[string]string) {
	t.mu.Lock()
	defer t.mu.Unlock()
	changeIDs, ok := t.bySession[sessionID]
	if !ok {
		return false, nil
	}
	delete(t.bySession, sessionID)
	done := map[string]string{}
	for _, changeID := range changeIDs {
		entry := t.waiting[changeID]
		if entry == nil {
			continue
		}
		delete(entry.sessions, sessionID)
		if len(entry.sessions) == 0 {
			delete(t.waiting, changeID)
			done[changeID] = entry.workspaceID
		}
	}
	return true, done
}

func (s *Service) subscribeLiveChangeEvents() {
	if s.eventBus == nil {
		return
	}
	for _, eventType := range []string{events.WorkspaceChangeApplied, events.WorkspaceChangeUndone} {
		if _, err := s.eventBus.Subscribe(eventType, s.handleLiveChangeEvent); err != nil {
			s.logger.Error("failed to subscribe to workspace change events",
				zap.String("event_type", eventType), zap.Error(err))
		}
	}
}

// handleLiveChangeEvent brings sessions in a step up to date with the step's
// session settings after an edit or its undo. Idle sessions change at once,
// stopped sessions on their next start, and running sessions at the end of
// their turn. An applying change is announced effective once all have it.
func (s *Service) handleLiveChangeEvent(ctx context.Context, event *bus.Event) error {
	change, ok := decodeChangeEvent(event)
	if !ok || change.Kind != wfmodels.ChangeKindStepUpdate {
		return nil
	}
	if !wfmodels.StepSessionSettingsChanged(change.Before, change.After) {
		return nil
	}
	waiting := s.applyStepSettingsToSessions(ctx, change.ResourceID)
	if !change.Applying {
		return nil
	}
	if !s.liveChanges.wait(change.ID, change.WorkspaceID, waiting) {
		s.publishChangeEffective(ctx, change.ID, change.WorkspaceID)
	}
	return nil
}

// applyStepSettingsToSessions applies the step's current session settings to
// the original session of every task in the step and returns the sessions
// that are mid-turn and must take them at their next turn boundary.
func (s *Service) applyStepSettingsToSessions(ctx context.Context, stepID string) []string {
	if s.workflowStepGetter == nil || s.repo == nil {
		return nil
	}
	lister, ok := s.repo.(workflowStepTaskLister)
	if !ok {
		return nil
	}
	step, err := s.workflowStepGetter.GetStep(ctx, stepID)
	if err != nil || step == nil {
		return nil
	}
	tasks, err := lister.ListTasksByWorkflowStep(ctx, stepID)
	if err != nil {
		s.logger.Warn("failed to list tasks for live step settings",
			zap.String("step_id", stepID), zap.Error(err))
		return nil
	}
	var waiting []string
	for _, task := range tasks {
		session := s.liveSettingsSession(ctx, task)
		if session == nil {
			continue
		}
		if session.State == models.TaskSessionStateRunning {
			waiting = append(waiting, session.ID)
		}
		s.applyWorkflowSessionConfig(ctx, task.ID, session, step, true)
	}
	return waiting
}

// liveSettingsSession returns the task's original session when it can still
// run, or nil.
func (s *Service) liveSettingsSession(ctx context.Context, task *models.Task) *models.TaskSession {
	if task == nil {
		return nil
	}
	session, err := s.originalTaskSession(ctx, task.ID)
	if err != nil || session == nil {
		return nil
	}
	switch session.State {
	case models.TaskSessionStateCompleted, models.TaskSessionStateFailed, models.TaskSessionStateCancelled:
		return nil
	}
	return session
}

// applyWaitingLiveChanges runs at a turn boundary. A session that changes
// were waiting for takes its step's current settings before the next prompt.
func (s *Service) applyWaitingLiveChanges(ctx context.Context, taskID, sessionID string) {
	waited, done := s.liveChanges.release(sessionID)
	if !waited {
		return
	}
	s.applyCurrentStepSettings(ctx, taskID, sessionID)
	for changeID, workspaceID := range done {
		s.publishChangeEffective(ctx, changeID, workspaceID)
	}
}

func (s *Service) applyCurrentStepSettings(ctx context.Context, taskID, sessionID string) {
	if s.repo == nil || s.workflowStepGetter == nil {
		return
	}
	task, err := s.repo.GetTask(ctx, taskID)
	if err != nil || task == nil || task.WorkflowStepID == "" {
		return
	}
	session := s.liveSettingsSession(ctx, task)
	if session == nil || session.ID != sessionID {
		return
	}
	step, err := s.workflowStepGetter.GetStep(ctx, task.WorkflowStepID)
	if err != nil || step == nil {
		return
	}
	s.applyWorkflowSessionConfig(ctx, task.ID, session, step, true)
}

func (s *Service) publishChangeEffective(ctx context.Context, changeID, workspaceID string) {
	if s.eventBus == nil {
		return
	}
	data := map[string]interface{}{"workspace_id": workspaceID, "change_id": changeID}
	if err := s.eventBus.Publish(ctx, events.WorkspaceChangeEffective,
		bus.NewEvent(events.WorkspaceChangeEffective, liveChangeEventSource, data)); err != nil {
		s.logger.Warn("failed to publish workspace change effective event",
			zap.String("change_id", changeID), zap.Error(err))
	}
}

// decodeChangeEvent reads the change from a change journal event, whether the
// bus delivered the original value or a decoded JSON map.
func decodeChangeEvent(event *bus.Event) (*wfmodels.WorkspaceChange, bool) {
	if event == nil {
		return nil, false
	}
	data, ok := event.Data.(map[string]interface{})
	if !ok {
		return nil, false
	}
	switch value := data["change"].(type) {
	case *wfmodels.WorkspaceChange:
		return value, value != nil
	case nil:
		return nil, false
	default:
		raw, err := json.Marshal(value)
		if err != nil {
			return nil, false
		}
		var change wfmodels.WorkspaceChange
		if json.Unmarshal(raw, &change) != nil {
			return nil, false
		}
		return &change, true
	}
}
