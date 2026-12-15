package handlers

import (
	"context"
	"encoding/json"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/kandev/kandev/internal/github"
	mcpprofile "github.com/kandev/kandev/internal/mcp/profile"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/settingscatalog"
	wf "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

type githubSettingsStub struct {
	executorSettingsStub
	current github.WorkspaceSettings
}

func (s *githubSettingsStub) ReadIntegrationForConfirmation(context.Context, settingscatalog.ResourceTarget) (any, error) {
	return &s.current, nil
}

func TestGitHubSettingsHold(t *testing.T) {
	ctx := context.Background()
	f := newHoldFixture(t)
	reg, err := settingscatalog.DefaultRegistry()
	require.NoError(t, err)
	f.handlers.settingsRegistry = reg
	p := mcpscope.Principal{WorkspaceID: "ws-parity", CallerTaskID: "task-1", CallerSessionID: "s1", Surface: mcpprofile.SurfaceKanbanTask}
	stub := &githubSettingsStub{current: github.WorkspaceSettings{WorkspaceID: p.WorkspaceID, UpdatedAt: time.Now().UTC()}}
	f.handlers.SetSettingsOperations(stub)
	d := ws.NewDispatcher()
	f.handlers.RegisterHandlers(d)
	send := func(workspace string) *ws.Message {
		req := map[string]any{"target": map[string]string{"resource_type": "github_settings", "workspace_id": workspace}, "changes": map[string]any{
			"github_settings.repo_scope_mode": "selected", "repo_scope_orgs": []string{"org"}, "repo_scope_repos": []map[string]string{{"owner": "acme", "name": "sample"}},
			"task_git_credentials_mode": "executor", "saved_presets": []map[string]string{{"query": "private-query"}}}}
		r, err := d.Dispatch(mcpscope.WithPrincipal(ctx, p), makeWSMessage(t, ws.ActionMCPUpdateSettings, req))
		require.NoError(t, err)
		return r
	}
	assertWSError(t, send("foreign"), ws.ErrorCodeForbidden)
	id := holdIDFrom(t, send(p.WorkspaceID))
	hold, err := f.handlers.workflowSvc.GetHold(ctx, id)
	require.NoError(t, err)
	raw, err := json.Marshal(hold)
	require.NoError(t, err)
	require.NotContains(t, string(raw), "private-query")
	require.Contains(t, string(raw), "acme/sample")
	require.Contains(t, string(raw), "executor")
	stub.current.UpdatedAt = stub.current.UpdatedAt.Add(time.Second)
	stale, err := f.handlers.ConfirmHold(ctx, p.WorkspaceID, id)
	require.NoError(t, err)
	require.Equal(t, wf.HoldStatusFailed, stale.Status)
	require.Zero(t, stub.writes)
	confirmed, err := f.handlers.ConfirmHold(ctx, p.WorkspaceID, holdIDFrom(t, send(p.WorkspaceID)))
	require.NoError(t, err)
	require.Equal(t, wf.HoldStatusConfirmed, confirmed.Status)
	require.Equal(t, 1, stub.writes)
}
