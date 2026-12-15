package handlers

import (
	"context"
	"encoding/json"
	"errors"

	"github.com/kandev/kandev/internal/agentctl/types/streams"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/plugins"
	workflowmodels "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

type confirmedPluginKey struct{}

// These fields are stored only in the private hold payload. An incoming
// plugin request cannot supply a binding or the execution identity.
type heldPluginCall struct {
	Request     pluginToolInvocationRequest
	ExecutionID string
	Binding     plugins.AgentToolApproval
}

func (h *Handlers) holdPluginCall(ctx context.Context, msg *ws.Message, req pluginToolInvocationRequest,
	invocation plugins.AgentToolInvocationContext, binding plugins.AgentToolApproval) (*ws.Message, error) {
	principal, ok := mcpscope.PrincipalFromContext(ctx)
	if !ok || !holdsInteractiveSurface(principal.Surface) || principal.WorkspaceID != invocation.WorkspaceID ||
		principal.CallerTaskID != invocation.TaskID || principal.CallerSessionID != invocation.SessionID {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeForbidden, "plugin confirmation requires the calling conversation", nil)
	}
	req.WorkspaceID = invocation.WorkspaceID
	req.TaskID = invocation.TaskID
	req.SessionID = invocation.SessionID
	payload, err := json.Marshal(heldPluginCall{Request: req, ExecutionID: invocation.ExecutionID, Binding: binding})
	if err != nil {
		return nil, err
	}
	stored := *msg
	stored.Payload = payload
	objects := []workflowmodels.HoldObject{{Kind: "plugin_tool", ID: req.PluginID + "/" + req.LocalName}}
	return h.storeAssistantHold(ctx, &stored, principal, "Run plugin tool", objects)
}

func restorePluginCall(ctx context.Context, hold *workflowmodels.AssistantHold) (context.Context, json.RawMessage, error) {
	var call heldPluginCall
	if json.Unmarshal(hold.Payload, &call) != nil || call.Request.WorkspaceID != hold.WorkspaceID ||
		call.Request.TaskID != hold.TaskID || call.Request.SessionID != hold.SessionID || call.Request.Surface != hold.Surface {
		return ctx, nil, errors.New("invalid plugin confirmation")
	}
	ctx = streams.WithMCPExecutionContext(ctx, streams.MCPExecutionContext{
		TaskID: hold.TaskID, SessionID: hold.SessionID, ExecutionID: call.ExecutionID,
	})
	ctx = context.WithValue(ctx, confirmedPluginKey{}, &call.Binding)
	payload, err := json.Marshal(call.Request)
	return ctx, payload, err
}
