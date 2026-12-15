package handlers

import (
	"context"
	"encoding/json"
	"testing"

	mcpprofile "github.com/kandev/kandev/internal/mcp/profile"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/settingscatalog"
	wf "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
	"github.com/stretchr/testify/require"
)

func TestRepositorySettingsHold(t *testing.T) {
	ctx := context.Background()
	svc, repo, caller, _ := newWorkspaceSourceAuthorizationFixture(t)
	f := newHoldFixture(t)
	f.handlers.taskSvc = svc
	registry, err := settingscatalog.DefaultRegistry()
	require.NoError(t, err)
	f.handlers.settingsRegistry = registry
	stub := &executorSettingsStub{}
	f.handlers.SetSettingsOperations(stub)
	d := ws.NewDispatcher()
	f.handlers.RegisterHandlers(d)
	p := mcpscope.Principal{WorkspaceID: caller.WorkspaceID, CallerTaskID: caller.ID, CallerSessionID: "session", Surface: mcpprofile.SurfaceKanbanTask}
	send := func(changes map[string]any, validate bool) *ws.Message {
		r, err := d.Dispatch(mcpscope.WithPrincipal(ctx, p), makeWSMessage(t, ws.ActionMCPUpdateSettings, map[string]any{
			"target":  map[string]string{"resource_type": "repository", "resource_id": "repository-sources"},
			"changes": changes, "options": map[string]bool{"validate_only": validate},
		}))
		require.NoError(t, err)
		return r
	}
	patch := map[string]any{"repository.setup_script": "private-command", "secret_bindings": []any{map[string]string{"key": "private-binding"}}}
	p.WorkspaceID = "foreign"
	assertWSError(t, send(patch, false), ws.ErrorCodeForbidden)
	p.WorkspaceID = caller.WorkspaceID
	stub.denied = true
	assertWSError(t, send(patch, false), ws.ErrorCodeForbidden)
	stub.denied = false
	assertWSError(t, send(map[string]any{"setup_script": "first", "repository.setup_script": "second"}, false), ws.ErrorCodeValidation)
	id := holdIDFrom(t, send(patch, false))
	stub.denied = true
	denied, err := f.handlers.ConfirmHold(ctx, p.WorkspaceID, id)
	require.NoError(t, err)
	require.Equal(t, wf.HoldStatusFailed, denied.Status)
	stub.denied = false
	id = holdIDFrom(t, send(patch, false))
	require.Zero(t, stub.writes)
	held, err := f.handlers.workflowSvc.GetHold(ctx, id)
	require.NoError(t, err)
	raw, err := json.Marshal(held)
	require.NoError(t, err)
	require.Contains(t, string(raw), "setup_script")
	require.Contains(t, string(raw), "secret_bindings")
	require.NotContains(t, string(raw), "private-")
	require.Len(t, held.Affected, len(patch)+1)
	current, err := repo.GetRepository(ctx, "repository-sources")
	require.NoError(t, err)
	current.Name = "Manual edit"
	require.NoError(t, repo.UpdateRepository(ctx, current))
	result, err := f.handlers.ConfirmHold(ctx, p.WorkspaceID, id)
	require.NoError(t, err)
	require.Equal(t, wf.HoldStatusFailed, result.Status)
	require.Zero(t, stub.writes)
	id = holdIDFrom(t, send(patch, false))
	result, err = f.handlers.ConfirmHold(ctx, p.WorkspaceID, id)
	require.NoError(t, err)
	require.Equal(t, wf.HoldStatusConfirmed, result.Status, result.Error)
	require.Equal(t, 1, stub.writes)
	require.Equal(t, ws.MessageTypeResponse, send(map[string]any{"remote_url": "https://example.invalid/team/repo.git"}, true).Type)
	require.Equal(t, 2, stub.writes, "validation goes directly to the settings adapter")
}
