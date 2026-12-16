package controller

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/kandev/kandev/internal/common/logger"
	"github.com/kandev/kandev/internal/events"
	"github.com/kandev/kandev/internal/events/bus"
	"github.com/kandev/kandev/internal/workflow/models"
)

func TestLiveChangeHistoryTracksApplicationAcrossReload(t *testing.T) {
	ctrl := journalController(t)
	before := journalMetric(t, "session_refresh_seconds", "count")
	ctx := context.Background()
	b := bus.NewMemoryEventBus(logger.Default())
	t.Cleanup(b.Close)
	ctrl.svc.SetChangeEventBus(b)
	step := models.WorkflowStep{ID: "edited"}
	after := step
	after.Events.OnEnter = []models.OnEnterAction{{Type: models.OnEnterConfigureSession, Config: map[string]interface{}{"rules": []any{map[string]any{"agent_name": "codex", "operation": "set", "model": "luna"}}}}}
	change := ctrl.svc.RecordResourceChange(ctx, models.ResourceChange{WorkspaceID: "ws", Kind: models.ChangeKindStepUpdate, ContainerID: "selection", ResourceID: "edited", Before: step, After: after})
	require.NotNil(t, change)
	rows, err := ctrl.ListChanges(ctx, "ws", models.ChangeListOptions{})
	require.NoError(t, err)
	require.Len(t, rows, 1)
	require.True(t, rows[0].Applying)
	require.False(t, rows[0].ApplyEffective)
	publish := func(subject string) {
		data := map[string]any{"change_id": change.ID, "workspace_id": "ws"}
		require.NoError(t, b.Publish(ctx, subject, bus.NewEvent(subject, "test", data)))
	}
	publish(events.WorkspaceChangeApplyFailed)
	page, err := ctrl.svc.ListHistory(ctx, "ws", "", 10)
	require.NoError(t, err)
	require.Len(t, page.Entries, 1)
	require.NotNil(t, page.Entries[0].Change)
	require.True(t, page.Entries[0].Change.ApplyFailed)
	require.False(t, page.Entries[0].Change.Applying)
	require.Equal(t, before, journalMetric(t, "session_refresh_seconds", "count"))
	publish(events.WorkspaceChangeEffective)
	publish(events.WorkspaceChangeEffective)
	require.Equal(t, before+1, journalMetric(t, "session_refresh_seconds", "count"))
	publish(events.WorkspaceChangeApplyFailed)
	loaded, err := ctrl.svc.GetChange(ctx, change.ID)
	require.NoError(t, err)
	require.False(t, loaded.ApplyFailed)
	require.False(t, loaded.Applying)
	require.True(t, loaded.ApplyEffective)
	rows, err = ctrl.ListChanges(ctx, "ws", models.ChangeListOptions{})
	require.NoError(t, err)
	require.True(t, rows[0].ApplyEffective)
}
