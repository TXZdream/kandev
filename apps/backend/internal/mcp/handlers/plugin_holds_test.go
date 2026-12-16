package handlers

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/kandev/kandev/internal/agentctl/types/streams"
	"github.com/kandev/kandev/internal/auth/authn"
	"github.com/kandev/kandev/internal/authz"
	mcpprofile "github.com/kandev/kandev/internal/mcp/profile"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/plugins/manifest"
	"github.com/kandev/kandev/internal/plugins/store"
	"github.com/kandev/kandev/internal/task/models"
	workflowmodels "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
	"github.com/stretchr/testify/require"
)

func TestPluginHoldPinsTheValidatedInvocation(t *testing.T) {
	h, registry, repo := workspaceReadHandler(t)
	seedMCPHandlerSession(t, repo, "workspace-task", "workspace-session", models.TaskSessionStateRunning)
	f := newHoldFixture(t)
	h.workflowSvc = f.handlers.workflowSvc
	h.messageQueue = f.queue
	impl := attachRecordingPlugin(t, h)
	d := ws.NewDispatcher()
	h.RegisterHandlers(d)
	principal := mcpscope.Principal{WorkspaceID: "ws-state-event", CallerTaskID: "workspace-task", CallerSessionID: "workspace-session", Surface: mcpprofile.SurfaceKanbanTask}
	ctx := streams.WithMCPExecutionContext(mcpscope.WithPrincipal(context.Background(), principal), streams.MCPExecutionContext{
		ExecutionID: "exec-original", TaskID: principal.CallerTaskID, SessionID: principal.CallerSessionID})
	install := func(version string) {
		tool := workspaceReadToolDeclaration(manifest.AgentToolSurfaceKanban)
		tool.Name = "publish"
		tool.InvocationScope = manifest.AgentToolInvocationScopeTask
		tool.Annotations = manifest.AgentToolAnnotations{}
		registry.Add(&store.Record{Manifest: manifest.Manifest{ID: "publisher", AgentTools: []manifest.AgentTool{tool}},
			Status: store.StatusActive, InstallationID: "install-1", AgentToolPolicyVersion: version})
	}
	install("v1")
	call := func(plugin, name string, args map[string]any) *ws.Message {
		resp, err := d.Dispatch(ctx, makeWSMessage(t, ws.ActionMCPInvokePluginTool, map[string]any{
			"plugin_id": plugin, "local_name": name, "surface": manifest.AgentToolSurfaceKanban,
			"invocation_id": "invoke-1", "arguments": args,
		}))
		require.NoError(t, err)
		return resp
	}
	require.Equal(t, ws.MessageTypeError, call("publisher", "publish", nil).Type)
	args := map[string]any{"key": "private-content"}
	first := call("publisher", "publish", args)
	id := holdIDFrom(t, first)
	require.Contains(t, string(first.Payload), "awaiting_user_confirmation")
	require.Contains(t, string(first.Payload), "\"text\"")
	require.Nil(t, impl.recorded())
	hold, err := h.workflowSvc.GetHold(ctx, id)
	require.NoError(t, err)
	public, err := json.Marshal(hold)
	require.NoError(t, err)
	require.NotContains(t, string(public), "private-content")
	require.Contains(t, string(public), "publisher")
	require.Contains(t, string(public), "publish")
	_, err = repo.DB().ExecContext(ctx, "UPDATE workspaces SET owner_id = ? WHERE id = ?", "owner", principal.WorkspaceID)
	require.NoError(t, err)
	require.NoError(t, repo.UpsertWorkspaceMember(ctx, &models.WorkspaceMember{
		WorkspaceID: principal.WorkspaceID, UserID: "viewer", Role: string(authz.WorkspaceRoleViewer),
	}))
	viewer := authn.WithIdentity(t.Context(), authn.Identity{UserID: "viewer", Role: authn.RoleMember})
	_, err = h.ConfirmHold(viewer, principal.WorkspaceID, id)
	require.ErrorIs(t, err, workflowmodels.ErrHoldDecisionForbidden)
	_, err = h.CancelHold(viewer, principal.WorkspaceID, id)
	require.ErrorIs(t, err, workflowmodels.ErrHoldDecisionForbidden)
	unchanged, err := h.workflowSvc.GetHold(ctx, id)
	require.NoError(t, err)
	require.Equal(t, workflowmodels.HoldStatusHeld, unchanged.Status)
	require.Nil(t, impl.recorded())
	require.Empty(t, f.queue.calls)
	install("v2")
	stale, err := h.ConfirmHold(context.Background(), principal.WorkspaceID, id)
	require.NoError(t, err)
	require.Equal(t, workflowmodels.HoldStatusFailed, stale.Status)
	require.Nil(t, impl.recorded())
	id = holdIDFrom(t, call("publisher", "publish", args))
	owner := authn.WithIdentity(t.Context(), authn.Identity{UserID: "owner", Role: authn.RoleMember})
	confirmed, err := h.ConfirmHold(owner, principal.WorkspaceID, id)
	require.NoError(t, err)
	require.Equal(t, workflowmodels.HoldStatusConfirmed, confirmed.Status, confirmed.Error)
	got := impl.recorded()
	require.NotNil(t, got)
	require.Equal(t, args, got.Arguments)
	require.Equal(t, "exec-original", got.Context.ExecutionID)
	require.Equal(t, "invoke-1", got.InvocationID)
	require.Equal(t, principal.WorkspaceID, got.Context.WorkspaceID)
	read := call(workspaceReaderPluginID, workspaceReadToolName, args)
	require.Equal(t, ws.MessageTypeResponse, read.Type)
	require.Contains(t, string(read.Payload), "workspace data")
}
