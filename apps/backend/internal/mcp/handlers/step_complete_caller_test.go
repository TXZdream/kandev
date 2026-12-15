package handlers

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/kandev/kandev/internal/auth/authn"
	"github.com/kandev/kandev/internal/authz"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/task/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

func TestStepCompleteRequiresBoundConversation(t *testing.T) {
	svc, repo := newTestTaskService(t)
	seedStepCompleteTarget(t, repo, "own-task", "own-session", "build", models.TaskSessionStateRunning)
	bus := &mcpRecordingEventBus{}
	h := newStepCompleteHandler(t, svc, repo, bus)
	d := ws.NewDispatcher()
	h.RegisterHandlers(d)
	msg := makeWSMessage(t, ws.ActionMCPStepComplete, map[string]any{"task_id": "own-task", "session_id": "own-session", "summary": "Ready"})
	for _, principal := range []mcpscope.Principal{
		{},
		{WorkspaceID: "ws-step-complete", CallerTaskID: "other", CallerSessionID: "own-session"},
		{WorkspaceID: "ws-step-complete", CallerTaskID: "own-task", CallerSessionID: "other"},
		{WorkspaceID: "other", CallerTaskID: "own-task", CallerSessionID: "own-session"},
	} {
		response, err := d.Dispatch(mcpscope.WithPrincipal(t.Context(), principal), msg)
		require.NoError(t, err)
		assertWSError(t, response, ws.ErrorCodeForbidden)
	}
	caller := mcpscope.Principal{WorkspaceID: "ws-step-complete", CallerTaskID: "own-task", CallerSessionID: "own-session"}
	_, err := repo.DB().ExecContext(t.Context(), "UPDATE workspaces SET owner_id = ? WHERE id = ?", "owner", caller.WorkspaceID)
	require.NoError(t, err)
	require.NoError(t, repo.UpsertWorkspaceMember(t.Context(), &models.WorkspaceMember{WorkspaceID: caller.WorkspaceID, UserID: "reader", Role: string(authz.WorkspaceRoleViewer)}))
	viewer := authn.WithIdentity(mcpscope.WithPrincipal(t.Context(), caller), authn.Identity{UserID: "reader", Role: authn.RoleMember})
	denied, err := d.Dispatch(viewer, msg)
	require.NoError(t, err)
	assertWSError(t, denied, ws.ErrorCodeForbidden)
	require.Empty(t, bus.events)
	session, err := repo.GetTaskSession(t.Context(), "own-session")
	require.NoError(t, err)
	_, found := models.LoadPendingStepSignal(session.Metadata)
	require.False(t, found)
	response, err := d.Dispatch(mcpscope.WithPrincipal(t.Context(), caller), msg)
	require.NoError(t, err)
	require.Equal(t, ws.MessageTypeResponse, response.Type)
	require.Contains(t, string(response.Payload), `"accepted":true`)
}

// Existing signal tests exercise the trusted tool's task and session binding.
func stepCompleteTestContext(ctx context.Context, msg *ws.Message) context.Context {
	var target struct {
		TaskID    string `json:"task_id"`
		SessionID string `json:"session_id"`
	}
	_ = json.Unmarshal(msg.Payload, &target)
	return mcpscope.WithPrincipal(ctx, mcpscope.Principal{WorkspaceID: "ws-step-complete", CallerTaskID: target.TaskID, CallerSessionID: target.SessionID})
}
