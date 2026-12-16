package handlers

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/kandev/kandev/internal/auth/authn"
	"github.com/kandev/kandev/internal/authz"
	mcpprofile "github.com/kandev/kandev/internal/mcp/profile"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	promptservice "github.com/kandev/kandev/internal/prompts/service"
	"github.com/kandev/kandev/internal/task/models"
	wf "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

func TestSharedPromptHoldConfirmsOnlyCurrentRevision(t *testing.T) {
	f := newHoldFixture(t)
	tasks, repo := newTestTaskService(t)
	f.handlers.taskSvc = tasks
	require.NoError(t, repo.CreateWorkspace(t.Context(), &models.Workspace{ID: "ws-parity", Name: "Team", OwnerID: "admin"}))
	require.NoError(t, repo.UpsertWorkspaceMember(t.Context(), &models.WorkspaceMember{
		WorkspaceID: "ws-parity", UserID: "member", Role: string(authz.WorkspaceRoleCollaborator),
	}))
	_, svc, _ := newPromptWriteFixture(t)
	f.handlers.SetPromptReader(svc)
	f.handlers.SetPromptWriter(svc, func() bool { return true })
	d := ws.NewDispatcher()
	f.handlers.RegisterHandlers(d)
	p := mcpscope.Principal{WorkspaceID: "ws-parity", CallerSessionID: "session-1", CallerTaskID: "task-1", Surface: mcpprofile.SurfaceConfiguration}
	admin := authn.WithIdentity(context.Background(), authn.Identity{UserID: "admin", Role: authn.RoleAdmin})
	member := authn.WithIdentity(context.Background(), authn.Identity{UserID: "member", Role: authn.RoleMember})
	send := func(ctx context.Context, action, content string) *ws.Message {
		resp, err := d.Dispatch(mcpscope.WithPrincipal(ctx, p), makeWSMessage(t, action, map[string]any{"name": " Release ", "content": content}))
		require.NoError(t, err)
		return resp
	}
	assertWSError(t, send(member, ws.ActionMCPCreateSharedPrompt, "private create"), ws.ErrorCodeForbidden)
	id := holdIDFrom(t, send(admin, ws.ActionMCPCreateSharedPrompt, "private create"))
	_, err := svc.GetPromptByName(admin, "Release")
	require.ErrorIs(t, err, promptservice.ErrPromptNotFound)
	held, err := f.handlers.workflowSvc.GetHold(admin, id)
	require.NoError(t, err)
	raw, err := json.Marshal(held)
	require.NoError(t, err)
	require.Contains(t, string(raw), "Release")
	require.NotContains(t, string(raw), "private create")
	created, err := f.handlers.ConfirmHold(admin, p.WorkspaceID, id)
	require.NoError(t, err)
	require.Equal(t, wf.HoldStatusConfirmed, created.Status)
	prompt, err := svc.GetPromptByName(admin, "Release")
	require.NoError(t, err)
	require.Equal(t, "private create", prompt.Content)
	id = holdIDFrom(t, send(admin, ws.ActionMCPUpdateSharedPrompt, "private edit"))
	_, err = svc.UpdatePromptContentForAgent(admin, "Release", "human revision")
	require.NoError(t, err)
	stale, err := f.handlers.ConfirmHold(admin, p.WorkspaceID, id)
	require.NoError(t, err)
	require.Equal(t, wf.HoldStatusFailed, stale.Status)
	denied, err := f.handlers.ConfirmHold(member, p.WorkspaceID, holdIDFrom(t, send(admin, ws.ActionMCPUpdateSharedPrompt, "private edit")))
	require.NoError(t, err)
	require.Equal(t, wf.HoldStatusFailed, denied.Status)
	prompt, err = svc.GetPromptByName(admin, "Release")
	require.NoError(t, err)
	require.Equal(t, "human revision", prompt.Content)
	saved, err := f.handlers.ConfirmHold(admin, p.WorkspaceID, holdIDFrom(t, send(admin, ws.ActionMCPUpdateSharedPrompt, "private edit")))
	require.NoError(t, err)
	require.Equal(t, wf.HoldStatusConfirmed, saved.Status)
	prompt, err = svc.GetPromptByName(admin, "Release")
	require.NoError(t, err)
	require.Equal(t, "private edit", prompt.Content)
	for _, call := range f.queue.calls {
		require.NotContains(t, call.Content, "private")
	}
}
