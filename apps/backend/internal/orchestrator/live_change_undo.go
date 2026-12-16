package orchestrator

import (
	"context"
	"encoding/json"
	"maps"
	"slices"
	"time"

	"github.com/kandev/kandev/internal/task/models"
	wfmodels "github.com/kandev/kandev/internal/workflow/models"
)

// A session has one active step layer. Keep only values that the step owns,
// separate from the original launch configuration and the shared receipt.
type liveStepBaseline struct {
	StepID     string            `json:"step_id"`
	ProfileID  string            `json:"profile_id"`
	Generation int64             `json:"generation"`
	Before     map[string]string `json:"before"`
	Applied    map[string]string `json:"applied"`
}

func (b liveStepBaseline) matches(session *models.TaskSession, stepID string) bool {
	return b.StepID == stepID && b.ProfileID == session.ExecutionProfileID && b.Generation == session.RouteGeneration
}

func loadLiveStepBaseline(session *models.TaskSession, stepID string) liveStepBaseline {
	var b liveStepBaseline
	if raw, ok := session.Metadata[models.SessionMetaKeyLiveStepBaseline]; ok {
		data, err := json.Marshal(raw)
		if err == nil && json.Unmarshal(data, &b) == nil && b.matches(session, stepID) && b.Before != nil && b.Applied != nil {
			return b
		}
	}
	return liveStepBaseline{StepID: stepID, ProfileID: session.ExecutionProfileID, Generation: session.RouteGeneration, Before: map[string]string{}, Applied: map[string]string{}}
}

func liveSettingsValues(model string, options map[string]string) map[string]string {
	values := make(map[string]string, len(options)+1)
	maps.Copy(values, options)
	if model != "" {
		values[sessionModelConfigKey] = model
	}
	return values
}

func liveSettingsTarget(values map[string]string) sessionConfigurationTarget {
	model := values[sessionModelConfigKey]
	delete(values, sessionModelConfigKey)
	return sessionConfigurationTarget{model: model, configOptions: values}
}

func (s *Service) applyEditedSessionConfig(ctx context.Context, session *models.TaskSession, step *wfmodels.WorkflowStep, preferLive bool) bool {
	target, decision := s.resolveWorkflowSessionConfigTarget(ctx, session.TaskID, session, step)
	if decision != configRequired {
		return decision == configUnchanged
	}
	b := loadLiveStepBaseline(session, step.ID)
	effective, _ := models.LoadEffectiveSessionRuntimeConfig(session)
	current := liveSettingsValues(effective.Model, effective.ConfigOptions)
	original, _ := models.LoadOriginalSessionEffectiveConfiguration(session.Metadata)
	fallback := liveSettingsValues(original.Model, original.ConfigOptions)
	for key, value := range liveSettingsValues(target.model, target.configOptions) {
		if old, ok := b.Applied[key]; !ok || old != current[key] {
			b.Before[key] = current[key]
			if b.Before[key] == "" {
				b.Before[key] = fallback[key]
			}
		}
		b.Applied[key] = value
	}
	if err := s.repo.SetSessionMetadataKey(ctx, session.ID, models.SessionMetaKeyLiveStepBaseline, b); err != nil {
		return false
	}
	return s.applyResolvedSessionConfig(ctx, session.TaskID, session, step, target, preferLive)
}

// Restore only the fields still owned by the edit. A user's later choice
// takes precedence. A restored rule supplies the intermediate value when
// several edits to the same step are undone in reverse order.
func (s *Service) restoreLiveSettings(ctx context.Context, session *models.TaskSession, step *wfmodels.WorkflowStep) {
	target, decision := s.resolveWorkflowSessionConfigTarget(ctx, session.TaskID, session, step)
	if decision == configUnavailable {
		return
	}
	b := loadLiveStepBaseline(session, step.ID)
	effective, _ := models.LoadEffectiveSessionRuntimeConfig(session)
	current := liveSettingsValues(effective.Model, effective.ConfigOptions)
	restored := liveSettingsValues(target.model, target.configOptions)
	for key, value := range b.Applied {
		if current[key] != value {
			delete(restored, key)
			delete(b.Applied, key)
			delete(b.Before, key)
			continue
		}
		if previous, ok := restored[key]; ok {
			b.Applied[key] = previous
			continue
		}
		restored[key] = b.Before[key]
		delete(b.Before, key)
		delete(b.Applied, key)
	}
	if len(restored) == 0 && session.Metadata[models.SessionMetaKeyLiveStepBaseline] == nil {
		return
	}
	s.restoreLiveStepValues(ctx, session, b, restored)
}

// Keep a pending restore separate from acknowledgements. An undone receipt
// must never become effective when the old turn eventually finishes.
type pendingStepRestore struct {
	stepID string
	owner  models.SessionRuntimeConfigOwner
	values map[string]string
}

func (b liveStepBaseline) restoredMetadata(session *models.TaskSession, values map[string]string) map[string]any {
	overrides, _ := models.LoadSessionRuntimeConfigOverrides(session.Metadata)
	if overrides.ConfigOptions == nil {
		overrides.ConfigOptions = map[string]string{}
	}
	for key, value := range values {
		switch {
		case key == sessionModelConfigKey:
			overrides.Model = value
		case value == "":
			delete(overrides.ConfigOptions, key)
		default:
			overrides.ConfigOptions[key] = value
		}
	}
	metadata := maps.Clone(session.Metadata)
	if metadata == nil {
		metadata = map[string]any{}
	}
	if len(b.Applied) == 0 {
		delete(metadata, models.SessionMetaKeyLiveStepBaseline)
	} else {
		metadata[models.SessionMetaKeyLiveStepBaseline] = b
	}
	if overrides.IsZero() {
		delete(metadata, models.SessionMetaKeyRuntimeConfigOverrides)
	} else {
		metadata[models.SessionMetaKeyRuntimeConfigOverrides] = overrides
	}
	return metadata
}

func (s *Service) restoreLiveStepValues(ctx context.Context, session *models.TaskSession, b liveStepBaseline, values map[string]string) {
	metadata := b.restoredMetadata(session, values)
	owner := models.SessionRuntimeConfigOwner{ExecutionProfileID: session.ExecutionProfileID, RouteGeneration: session.RouteGeneration}
	writer, ok := s.repo.(interface {
		UpdateTaskSessionRuntimeConfigIfCurrentRoute(context.Context, string, models.SessionRuntimeConfigOwner, time.Time, map[string]any) (bool, error)
	})
	if !ok {
		return
	}
	saved, err := writer.UpdateTaskSessionRuntimeConfigIfCurrentRoute(ctx, session.ID, owner, session.UpdatedAt, metadata)
	if err != nil || !saved {
		s.warnWorkflowSessionConfig(ctx, session.TaskID, session.ID, b.StepID, "The session changed before its previous settings could be restored.")
		return
	}
	if session.State == models.TaskSessionStateCancelled {
		s.liveChanges.restores.Delete(session.ID)
		return
	}
	if len(values) == 0 {
		return
	}
	s.liveChanges.restores.Store(session.ID, &pendingStepRestore{stepID: b.StepID, owner: owner, values: values})
	if session.State != models.TaskSessionStateRunning {
		s.applyPendingStepRestore(ctx, session.TaskID, session.ID)
	}
}

func (s *Service) applyPendingStepRestore(ctx context.Context, taskID, sessionID string) {
	raw, ok := s.liveChanges.restores.Load(sessionID)
	if !ok {
		return
	}
	pending := raw.(*pendingStepRestore)
	task, err := s.repo.GetTask(ctx, taskID)
	if err != nil || task == nil {
		return
	}
	session, err := s.liveSettingsSession(ctx, task.ID)
	if err != nil {
		return
	}
	if task.WorkflowStepID != pending.stepID || session == nil || session.ID != sessionID || session.RouteGeneration != pending.owner.RouteGeneration || session.ExecutionProfileID != pending.owner.ExecutionProfileID {
		s.liveChanges.restores.CompareAndDelete(sessionID, pending)
		return
	}
	values := pending.currentValues(session)
	if len(values) > 0 && s.agentManager.IsAgentReadyForPrompt(ctx, sessionID) {
		if _, failed := s.sendWorkflowSessionConfig(ctx, sessionID, liveSettingsTarget(values)); len(failed) > 0 {
			s.warnWorkflowSessionConfig(ctx, task.ID, sessionID, pending.stepID, "Some previous session settings could not be restored. Retrying at the next turn boundary.")
			return
		}
	}
	s.liveChanges.restores.CompareAndDelete(sessionID, pending)
}

func (t *liveChangeTracker) forget(changeID string) {
	t.mu.Lock()
	defer t.mu.Unlock()
	entry := t.waiting[changeID]
	if entry == nil {
		return
	}
	for id := range entry.sessions {
		remaining := slices.DeleteFunc(t.bySession[id], func(value string) bool { return value == changeID })
		if len(remaining) == 0 {
			delete(t.bySession, id)
		} else {
			t.bySession[id] = remaining
		}
	}
	delete(t.waiting, changeID)
}

func (pending *pendingStepRestore) currentValues(session *models.TaskSession) map[string]string {
	overrides, _ := models.LoadSessionRuntimeConfigOverrides(session.Metadata)
	values := liveSettingsValues(overrides.Model, overrides.ConfigOptions)
	for key, value := range values {
		if value == "" || value != pending.values[key] {
			delete(values, key)
		}
	}
	return values
}
