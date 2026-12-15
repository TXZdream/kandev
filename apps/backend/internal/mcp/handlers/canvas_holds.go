package handlers

import (
	"context"
	"encoding/json"
	"errors"

	"github.com/kandev/kandev/internal/agentctl/types/streams"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	wf "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

// CanvasApproval binds the reviewed target and package to a single execution.
type CanvasApproval struct {
	WorkspaceID string
	Fingerprint string
	Affected    []wf.HoldObject
}

type CanvasReview struct {
	Preview  bool
	Approved *CanvasApproval
}

type confirmedCanvasKey struct{}

type heldCanvas struct {
	Agent    CanvasAgentContext
	Request  json.RawMessage
	Approval CanvasApproval
}

func restoreCanvasCall(ctx context.Context, hold *wf.AssistantHold) (context.Context, json.RawMessage, error) {
	var call heldCanvas
	if json.Unmarshal(hold.Payload, &call) != nil || call.Agent.ExecutionID == "" || call.Agent.SessionID != hold.SessionID ||
		call.Agent.TaskID != hold.TaskID || call.Approval.WorkspaceID != hold.WorkspaceID || call.Approval.Fingerprint == "" {
		return ctx, nil, errors.New("invalid canvas confirmation")
	}
	ctx = streams.WithMCPExecutionContext(ctx, streams.MCPExecutionContext{ExecutionID: call.Agent.ExecutionID, TaskID: hold.TaskID, SessionID: hold.SessionID})
	return context.WithValue(ctx, confirmedCanvasKey{}, &call.Approval), call.Request, nil
}

func (h *Handlers) canvasMutation(ctx context.Context, msg *ws.Message, agent CanvasAgentContext, run func(CanvasReview) (any, error)) (*ws.Message, error) {
	principal, ok := mcpscope.PrincipalFromContext(ctx)
	if !ok || !holdsInteractiveSurface(principal.Surface) {
		result, err := run(CanvasReview{})
		return h.canvasServiceResponse(msg, result, err)
	}
	if principal.CallerTaskID != agent.TaskID || principal.CallerSessionID != agent.SessionID || principal.WorkspaceID == "" {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeForbidden, "canvas confirmation requires the calling conversation", nil)
	}
	if approval, _ := ctx.Value(confirmedCanvasKey{}).(*CanvasApproval); approval != nil {
		result, err := run(CanvasReview{Approved: approval})
		return h.canvasServiceResponse(msg, result, err)
	}
	result, err := run(CanvasReview{Preview: true})
	if err != nil {
		return h.canvasServiceResponse(msg, nil, err)
	}
	approval, ok := result.(*CanvasApproval)
	if !ok || approval == nil || approval.WorkspaceID != principal.WorkspaceID || approval.Fingerprint == "" || len(approval.Affected) == 0 {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeForbidden, "canvas preview is unavailable", nil)
	}
	stored := *msg
	stored.Payload, err = json.Marshal(heldCanvas{Agent: agent, Request: msg.Payload, Approval: *approval})
	if err != nil {
		return nil, err
	}
	return h.storeAssistantHold(ctx, &stored, principal, irreversibleActions[msg.Action], approval.Affected)
}

// Only return identifiers needed to continue authoring, never the scaffold or manifest.
func canvasOutcome(payload json.RawMessage) json.RawMessage {
	var result struct {
		CanvasID           string `json:"canvas_id,omitempty"`
		SourcePath         string `json:"source_path,omitempty"`
		Activated          *bool  `json:"activated,omitempty"`
		PermissionRequired *bool  `json:"permission_required,omitempty"`
		Release            *struct {
			ID string `json:"id"`
		} `json:"release,omitempty"`
	}
	if json.Unmarshal(payload, &result) != nil {
		return nil
	}
	data, _ := json.Marshal(result)
	return data
}
