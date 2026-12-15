package handlers

import (
	"context"
	"encoding/json"
	"testing"

	mcpprofile "github.com/kandev/kandev/internal/mcp/profile"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/task/models"
	"github.com/kandev/kandev/internal/task/service"
	workflowmodels "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
	"github.com/stretchr/testify/require"
)

func TestExecutorProfileHoldWaitsAndRejectsStaleEdits(t *testing.T) {
	f := newHoldFixture(t)
	svc, _ := newTestTaskService(t)
	h := f.handlers
	h.taskSvc = svc
	d := ws.NewDispatcher()
	h.RegisterHandlers(d)
	ctx := mcpscope.WithPrincipal(context.Background(), mcpscope.Principal{
		WorkspaceID: "ws-parity", CallerTaskID: "task-1", CallerSessionID: "session-1", Surface: mcpprofile.SurfaceConfiguration,
	})
	executor, err := svc.CreateExecutor(ctx, &service.CreateExecutorRequest{Name: "Docker", Type: models.ExecutorTypeLocalDocker, Status: models.ExecutorStatusActive, Resumable: true})
	require.NoError(t, err)
	request := func(action string, args map[string]any) string {
		response, callErr := d.Dispatch(ctx, makeWSMessage(t, action, args))
		require.NoError(t, callErr)
		return holdIDFrom(t, response)
	}
	id := request(ws.ActionMCPCreateExecutorProfile, map[string]any{"executor_id": executor.ID, "name": "Builder", "prepare_script": "private-script"})
	rows, err := svc.ListExecutorProfiles(ctx, executor.ID)
	require.NoError(t, err)
	require.Empty(t, rows)
	held, err := h.workflowSvc.GetHold(ctx, id)
	require.NoError(t, err)
	public, err := json.Marshal(held)
	require.NoError(t, err)
	require.Contains(t, string(public), "Builder")
	require.Contains(t, string(public), executor.Name)
	require.NotContains(t, string(public), "private-script")
	require.Contains(t, string(public), "prepare_script")
	confirmed, err := h.ConfirmHold(context.Background(), "ws-parity", id)
	require.NoError(t, err)
	require.Equal(t, workflowmodels.HoldStatusConfirmed, confirmed.Status, confirmed.Error)
	rows, err = svc.ListExecutorProfiles(ctx, executor.ID)
	require.NoError(t, err)
	require.Len(t, rows, 1)
	require.Equal(t, "private-script", rows[0].PrepareScript)
	require.NotContains(t, f.queue.calls[0].Content, "private-script")
	rename := func(name string) string {
		return request(ws.ActionMCPUpdateExecutorProfile, map[string]any{"profile_id": rows[0].ID, "name": name})
	}
	older := rename("Older")
	newer := rename("Newer")
	confirmed, err = h.ConfirmHold(context.Background(), "ws-parity", newer)
	require.NoError(t, err)
	require.Equal(t, workflowmodels.HoldStatusConfirmed, confirmed.Status, confirmed.Error)
	stale, err := h.ConfirmHold(context.Background(), "ws-parity", older)
	require.NoError(t, err)
	require.Equal(t, workflowmodels.HoldStatusFailed, stale.Status)
	current, err := svc.GetExecutorProfile(ctx, rows[0].ID)
	require.NoError(t, err)
	require.Equal(t, "Newer", current.Name)
}
