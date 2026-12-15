package handlers

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"

	mcpprofile "github.com/kandev/kandev/internal/mcp/profile"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/task/service"
	wf "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

func TestTaskCleanupHoldShowsConsentAndRejectsChangedTargets(t *testing.T) {
	ctx := context.Background()
	svc, repo, parent, task := newWorkspaceSourceAuthorizationFixture(t)
	f := newHoldFixture(t)
	f.handlers.taskSvc = svc
	f.handlers.handoffSvc = service.NewHandoffService(repo, repo, nil, nil, nil, testLogger(t))
	f.dispatcher = ws.NewDispatcher()
	f.handlers.RegisterHandlers(f.dispatcher)
	send := func(workspace, mode string, discard, unverified bool) *ws.Message {
		p := mcpscope.Principal{WorkspaceID: workspace, CallerTaskID: parent.ID, CallerSessionID: "session", Surface: mcpprofile.SurfaceConfiguration}
		response, err := f.dispatcher.Dispatch(mcpscope.WithPrincipal(ctx, p), makeWSMessage(t, ws.ActionMCPDeleteTask, map[string]any{"task_id": task.ID, "workspace_cleanup": mode, "discard_worktree_changes": discard, "allow_unverified_workspace_changes": unverified}))
		require.NoError(t, err)
		return response
	}
	workspace := task.WorkspaceID
	assertWSError(t, send("foreign", "", false, false), ws.ErrorCodeNotFound)
	assertWSError(t, send(workspace, "retain", true, false), ws.ErrorCodeValidation)
	for _, tc := range []struct {
		mode                string
		discard, unverified bool
		expected            string
	}{
		{"", false, false, "delete"}, {"delete", true, false, "discard"}, {"delete", true, true, "unverified"}, {"retain", false, false, "retain"},
	} {
		id := holdIDFrom(t, send(workspace, tc.mode, tc.discard, tc.unverified))
		row, err := f.handlers.workflowSvc.GetHold(ctx, id)
		require.NoError(t, err)
		require.Len(t, row.Affected, 2)
		require.Equal(t, wf.HoldObject{Kind: "task_cleanup", ID: tc.expected}, row.Affected[1])
		_, err = f.handlers.CancelHold(ctx, workspace, id)
		require.NoError(t, err)
	}
	id := holdIDFrom(t, send(workspace, "", false, false))
	_, err := repo.DB().ExecContext(ctx, "UPDATE tasks SET title=? WHERE id=?", "Renamed", task.ID)
	require.NoError(t, err)
	stale, err := f.handlers.ConfirmHold(ctx, workspace, id)
	require.NoError(t, err)
	require.Equal(t, wf.HoldStatusFailed, stale.Status)
	_, err = repo.GetTask(ctx, task.ID)
	require.NoError(t, err)
	confirmed, err := f.handlers.ConfirmHold(ctx, workspace, holdIDFrom(t, send(workspace, "", false, false)))
	require.NoError(t, err)
	require.Equal(t, wf.HoldStatusConfirmed, confirmed.Status, confirmed.Error)
	_, err = repo.GetTask(ctx, task.ID)
	require.Error(t, err)
}
