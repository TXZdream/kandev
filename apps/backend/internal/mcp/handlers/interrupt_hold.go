package handlers

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"slices"

	"github.com/kandev/kandev/internal/authz"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/orchestrator"
	"github.com/kandev/kandev/internal/task/models"
	wf "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

type messageTaskRequest struct {
	TaskID            string `json:"task_id"`
	SessionID         string `json:"session_id"`
	Prompt            string `json:"prompt"`
	SenderTaskID      string `json:"sender_task_id"`
	SenderSessionID   string `json:"sender_session_id"`
	DeliveryMode      string `json:"delivery_mode"`
	ReplyToQuestionID string `json:"reply_to_question_id"`
	OperationID       string `json:"operation_id"`
}

type heldInterrupt struct {
	messageTaskRequest
	OriginIncarnation string
	Target            orchestrator.StopSessionIdentity
	ExpandedDigest    [sha256.Size]byte
}

// Review before claiming a send operation or answering a parent question.
// The original selector stays intact for operation replay. Confirmation pins
// delivery to the reviewed session, even when the caller omitted its ID.
func (h *Handlers) reviewInterrupt(ctx context.Context, msg *ws.Message, req messageTaskRequest, task *models.Task, session *models.TaskSession, prompt string) (context.Context, *ws.Message, error) {
	if task.ParentID == "" || task.ParentID != req.SenderTaskID {
		return ctx, wsError(msg.ID, msg.Action, ws.ErrorCodeForbidden, `delivery_mode="interrupt" is only allowed when the sender is the target task's direct parent`), nil
	}
	p, ok := mcpscope.PrincipalFromContext(ctx)
	if !ok || !holdsInteractiveSurface(p.Surface) {
		return ctx, nil, nil
	}
	if task.WorkspaceID != p.WorkspaceID || h.taskSvc.AuthorizeTaskScope(ctx, task.ID, authz.ScopeSessionControl) != nil {
		return ctx, wsError(msg.ID, msg.Action, ws.ErrorCodeForbidden, "You need permission to interrupt this child session."), nil
	}
	caller, err := h.taskSvc.GetTaskSession(ctx, p.CallerSessionID)
	if err != nil || caller == nil || caller.QueueIncarnationID == "" || session.QueueIncarnationID == "" || session.TaskID != task.ID {
		return ctx, wsError(msg.ID, msg.Action, ws.ErrorCodeUnavailable, "Could not verify session identity."), nil
	}
	turn, err := h.taskSvc.GetActiveTurn(ctx, session.ID)
	if err != nil {
		return ctx, wsError(msg.ID, msg.Action, ws.ErrorCodeUnavailable, "Could not verify the child turn."), nil
	}
	turnID := ""
	if turn != nil {
		turnID = turn.ID
	}
	call := heldInterrupt{messageTaskRequest: req, OriginIncarnation: caller.QueueIncarnationID, Target: orchestrator.StopIdentity(session, turnID), ExpandedDigest: sha256.Sum256([]byte(prompt))}
	return h.confirmOrStoreInterrupt(ctx, msg, p, call, task, session.ID)
}

func (h *Handlers) confirmOrStoreInterrupt(ctx context.Context, msg *ws.Message, p mcpscope.Principal, call heldInterrupt, task *models.Task, sessionID string) (context.Context, *ws.Message, error) {
	affected := []wf.HoldObject{{Kind: "task", ID: task.ID, Name: task.Title}, {Kind: "task_session", ID: sessionID, Name: call.Target.Name}}
	if hold, _ := ctx.Value(holdConfirmedKey{}).(*wf.AssistantHold); hold != nil {
		var saved heldInterrupt
		if json.Unmarshal(hold.Payload, &saved) != nil || saved != call || !slices.Equal(affected, hold.Affected) {
			return ctx, wsError(msg.ID, msg.Action, ws.ErrorCodeConflict, "The child session, turn or message changed. Review the interrupt again."), nil
		}
		review := orchestrator.ReviewedTaskStop{TaskID: task.ID, WorkspaceID: task.WorkspaceID, ParentID: task.ParentID, Title: task.Title, Sessions: map[string]orchestrator.StopSessionIdentity{sessionID: call.Target}}
		return orchestrator.WithReviewedTaskStop(ctx, review), nil, nil
	}
	payload, err := json.Marshal(call)
	if err != nil {
		return ctx, nil, err
	}
	stored := *msg
	stored.Payload = payload
	resp, err := h.storeAssistantHold(ctx, &stored, p, "Interrupt child task", affected)
	return ctx, resp, err
}
