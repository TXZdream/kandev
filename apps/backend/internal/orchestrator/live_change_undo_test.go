package orchestrator

import (
	"context"
	"encoding/json"
	"sync/atomic"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/kandev/kandev/internal/events"
	"github.com/kandev/kandev/internal/events/bus"
	"github.com/kandev/kandev/internal/task/models"
	sqliterepo "github.com/kandev/kandev/internal/task/repository/sqlite"
	wfmodels "github.com/kandev/kandev/internal/workflow/models"
)

func undoLiveStep(t *testing.T, f liveChangeFixture, event *bus.Event) {
	t.Helper()
	change, ok := decodeChangeEvent(event)
	require.True(t, ok)
	var step wfmodels.WorkflowStep
	require.NoError(t, json.Unmarshal(change.Before, &step))
	f.svc.workflowStepGetter.(*mockStepGetter).steps[liveStepID] = &step
	undone := *change
	undone.Status = wfmodels.ChangeStatusUndone
	undone.Applying = false
	require.NoError(t, f.svc.handleLiveChangeEvent(t.Context(), bus.NewEvent(events.WorkspaceChangeUndone, "test", map[string]any{"change": &undone})))
}

func TestLiveChangeUndoRestoresSessionSelections(t *testing.T) {
	for _, mode := range []string{"idle", "busy", "offline", "stopped", "later edit"} {
		t.Run(mode, func(t *testing.T) {
			var ready atomic.Bool
			ready.Store(mode == "idle" || mode == "later edit" || mode == "stopped")
			state := models.TaskSessionStateWaitingForInput
			switch mode {
			case "busy":
				state = models.TaskSessionStateRunning
			case "stopped":
				state = models.TaskSessionStateCancelled
			}
			f := newLiveChangeFixture(t, state, &ready)
			f.agent.setSessionConfigSupported = true
			ctx := t.Context()
			repo := f.svc.repo.(*sqliterepo.Repository)
			cfg := models.SessionRuntimeConfig{Model: "prior", ConfigOptions: map[string]string{"effort": "low", "verbosity": "short"}}
			require.NoError(t, repo.SetSessionMetadataKey(ctx, liveSessionID, models.SessionMetaKeyRuntimeConfigOverrides, cfg))
			step := configureSessionStep(liveStepID, "codex", "set", liveModel, map[string]string{"effort": "high"})
			f.svc.workflowStepGetter.(*mockStepGetter).steps[liveStepID] = step
			event := liveStepUpdateEvent(t)
			change, _ := decodeChangeEvent(event)
			var err error
			change.After, err = json.Marshal(step)
			require.NoError(t, err)
			require.NoError(t, f.svc.handleLiveChangeEvent(ctx, event))
			if mode != "busy" {
				expectEffective(t, f.effective)
			}
			launch := newReleaseTaskService(t, repo)
			info, err := launch.GetWorkspaceInfoForSession(ctx, liveTaskID, liveSessionID)
			require.NoError(t, err)
			require.Equal(t, liveModel, info.RuntimeModel)
			require.Equal(t, "high", info.RuntimeConfigOptions["effort"])
			if mode == "later edit" {
				cfg.Model = "manual"
				require.NoError(t, repo.SetSessionMetadataKey(ctx, liveSessionID, models.SessionMetaKeyRuntimeConfigOverrides, models.SessionRuntimeConfig{Model: cfg.Model, ConfigOptions: info.RuntimeConfigOptions}))
			}
			undoLiveStep(t, f, event)
			info, err = launch.GetWorkspaceInfoForSession(ctx, liveTaskID, liveSessionID)
			require.NoError(t, err)
			require.Equal(t, cfg.Model, info.RuntimeModel)
			require.Equal(t, cfg.ConfigOptions, info.RuntimeConfigOptions)
			if mode == "busy" {
				require.Empty(t, f.agent.setSessionModelCalls)
				ready.Store(true)
				f.svc.applyWaitingLiveChanges(ctx, liveTaskID, liveSessionID)
				require.Empty(t, f.effective)
				require.Empty(t, f.svc.liveChanges.pending(liveSessionID))
			}
			if mode == "stopped" || mode == "offline" {
				require.Empty(t, f.agent.setSessionModelCalls)
				return
			}
			if mode == "later edit" {
				require.Len(t, f.agent.setSessionModelCalls, 1)
			} else {
				require.NotEmpty(t, f.agent.setSessionModelCalls)
				require.Equal(t, "prior", f.agent.setSessionModelCalls[len(f.agent.setSessionModelCalls)-1].ModelID)
			}
			require.NotEmpty(t, f.agent.setSessionConfigCalls)
			require.Equal(t, "low", f.agent.setSessionConfigCalls[len(f.agent.setSessionConfigCalls)-1].Value)
		})
	}
}

func TestLiveChangeUndoReappliesPreviousRuleAtTurnEnd(t *testing.T) {
	var ready atomic.Bool
	ready.Store(true)
	f := newLiveChangeFixture(t, models.TaskSessionStateWaitingForInput, &ready)
	repo := f.svc.repo.(*sqliterepo.Repository)
	ctx := t.Context()
	event := liveStepUpdateEvent(t)
	change, _ := decodeChangeEvent(event)
	previous := configureSessionStep(liveStepID, "codex", "set", "previous-model", nil)
	var err error
	change.Before, err = json.Marshal(previous)
	require.NoError(t, err)
	require.NoError(t, f.svc.handleLiveChangeEvent(ctx, event))
	expectEffective(t, f.effective)
	require.NoError(t, repo.UpdateTaskSessionState(ctx, liveSessionID, models.TaskSessionStateRunning, ""))
	undoLiveStep(t, f, event)
	require.Len(t, f.agent.setSessionModelCalls, 1)
	f.agent.setSessionModelErr = context.Canceled
	f.svc.applyWaitingLiveChanges(ctx, liveTaskID, liveSessionID)
	require.Len(t, f.agent.setSessionModelCalls, 2)
	f.agent.setSessionModelErr = nil
	f.svc.applyWaitingLiveChanges(ctx, liveTaskID, liveSessionID)
	f.svc.applyWaitingLiveChanges(ctx, liveTaskID, liveSessionID)
	require.Len(t, f.agent.setSessionModelCalls, 3)
	require.Equal(t, "previous-model", f.agent.setSessionModelCalls[2].ModelID)
	require.Empty(t, f.effective)
}
