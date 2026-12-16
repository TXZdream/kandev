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

// liveChangeTracker tracks outstanding session updates. Busy and failed
// sessions retry with current settings at their next turn boundary.
// Process-local: after a restart, launch applies the persisted settings.
type liveChangeTracker struct {
	mu       sync.Mutex
	restores sync.Map // session ID -> *pendingStepRestore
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
	if _, exists := t.waiting[changeID]; exists {
		return true
	}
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

// pending snapshots only the changes known before a session update starts.
func (t *liveChangeTracker) pending(sessionID string) map[string]string {
	t.mu.Lock()
	defer t.mu.Unlock()
	if len(t.bySession[sessionID]) == 0 {
		return nil
	}
	pending := make(map[string]string)
	for _, id := range t.bySession[sessionID] {
		if entry := t.waiting[id]; entry != nil {
			pending[id] = entry.workspaceID
		}
	}
	return pending
}

// release acknowledges only the settings included in this successful attempt.
func (t *liveChangeTracker) release(sessionID string, applied map[string]string) map[string]string {
	t.mu.Lock()
	defer t.mu.Unlock()
	ids := t.bySession[sessionID]
	keep := ids[:0]
	done := map[string]string{}
	for _, id := range ids {
		if _, ok := applied[id]; !ok {
			keep = append(keep, id)
			continue
		}
		entry := t.waiting[id]
		if entry == nil {
			continue
		}
		delete(entry.sessions, sessionID)
		if len(entry.sessions) == 0 {
			delete(t.waiting, id)
			done[id] = entry.workspaceID
		}
	}
	if len(keep) == 0 {
		delete(t.bySession, sessionID)
	} else {
		t.bySession[sessionID] = keep
	}
	return done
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
	undo := event.Type == events.WorkspaceChangeUndone
	if undo {
		s.liveChanges.forget(change.ID)
	}
	step, sessions, ok := s.liveStepSessions(ctx, change.ResourceID)
	if !ok {
		if change.Applying {
			s.publishApplyResult(ctx, change.ID, change.WorkspaceID, false)
		}
		return nil
	}
	if undo {
		for _, session := range sessions {
			s.restoreLiveSettings(ctx, session, step)
		}
		return nil
	}
	s.applyLiveStepChange(ctx, change, step, sessions)
	return nil
}

func (s *Service) applyLiveStepChange(ctx context.Context, change *wfmodels.WorkspaceChange, step *wfmodels.WorkflowStep, sessions []*models.TaskSession) {
	if change.Applying {
		ids := make([]string, 0, len(sessions))
		for _, session := range sessions {
			ids = append(ids, session.ID)
		}
		if !s.liveChanges.wait(change.ID, change.WorkspaceID, ids) {
			s.publishApplyResult(ctx, change.ID, change.WorkspaceID, true)
			return
		}
	}
	for _, session := range sessions {
		busy := session.State == models.TaskSessionStateRunning
		saved := s.applyEditedSessionConfig(ctx, session, step, !busy && session.State != models.TaskSessionStateCancelled)
		if change.Applying && (!busy || !saved) {
			s.finishLiveAttempt(ctx, session.ID, map[string]string{change.ID: change.WorkspaceID}, saved)
		}
	}
}

// A failed lookup cannot establish that a step has no affected sessions.
func (s *Service) liveStepSessions(ctx context.Context, stepID string) (*wfmodels.WorkflowStep, []*models.TaskSession, bool) {
	lister, ok := s.repo.(workflowStepTaskLister)
	if !ok || s.workflowStepGetter == nil {
		return nil, nil, false
	}
	step, err := s.workflowStepGetter.GetStep(ctx, stepID)
	if err != nil || step == nil {
		return nil, nil, false
	}
	tasks, err := lister.ListTasksByWorkflowStep(ctx, stepID)
	if err != nil {
		s.logger.Warn("failed to list tasks for live step settings", zap.String("step_id", stepID), zap.Error(err))
		return nil, nil, false
	}
	var sessions []*models.TaskSession
	for _, task := range tasks {
		if task == nil {
			return nil, nil, false
		}
		session, err := s.liveSettingsSession(ctx, task.ID)
		if err != nil {
			return nil, nil, false
		}
		if session != nil {
			sessions = append(sessions, session)
		}
	}
	return step, sessions, true
}

func (s *Service) liveSettingsSession(ctx context.Context, taskID string) (*models.TaskSession, error) {
	session, err := s.originalTaskSession(ctx, taskID)
	if err != nil || session == nil {
		return nil, err
	}
	// A user-stopped session can resume with its saved settings on the same route.
	switch session.State {
	case models.TaskSessionStateCompleted, models.TaskSessionStateFailed:
		return nil, nil
	}
	return session, nil
}

func (s *Service) applyWaitingLiveChanges(ctx context.Context, taskID, sessionID string) {
	s.applyPendingStepRestore(ctx, taskID, sessionID)
	pending := s.liveChanges.pending(sessionID)
	if len(pending) == 0 {
		return
	}
	applied := s.applyCurrentStepSettings(ctx, taskID, sessionID)
	s.finishLiveAttempt(ctx, sessionID, pending, applied)
}

func (s *Service) finishLiveAttempt(ctx context.Context, sessionID string, pending map[string]string, applied bool) {
	if applied {
		pending = s.liveChanges.release(sessionID, pending)
	}
	for changeID, workspaceID := range pending {
		s.publishApplyResult(ctx, changeID, workspaceID, applied)
	}
}

func (s *Service) applyCurrentStepSettings(ctx context.Context, taskID, sessionID string) bool {
	if s.repo == nil || s.workflowStepGetter == nil {
		return false
	}
	task, err := s.repo.GetTask(ctx, taskID)
	if err != nil || task == nil {
		return false
	}
	session, err := s.liveSettingsSession(ctx, task.ID)
	if err != nil {
		return false
	}
	if session == nil || session.ID != sessionID || task.WorkflowStepID == "" {
		return true
	}
	step, err := s.workflowStepGetter.GetStep(ctx, task.WorkflowStepID)
	if err != nil || step == nil {
		return false
	}
	return s.applyEditedSessionConfig(ctx, session, step, true)
}

func (s *Service) publishApplyResult(ctx context.Context, changeID, workspaceID string, applied bool) {
	if s.eventBus == nil {
		return
	}
	eventType := events.WorkspaceChangeEffective
	if !applied {
		eventType = events.WorkspaceChangeApplyFailed
	}
	data := map[string]interface{}{"workspace_id": workspaceID, "change_id": changeID}
	if err := s.eventBus.Publish(ctx, eventType, bus.NewEvent(eventType, liveChangeEventSource, data)); err != nil {
		s.logger.Warn("failed to publish workspace change result", zap.String("change_id", changeID), zap.Error(err))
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
