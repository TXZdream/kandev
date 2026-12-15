package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"maps"
	"sort"

	"github.com/kandev/kandev/internal/authz"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/orchestrator"
	"github.com/kandev/kandev/internal/task/models"
	wf "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

// A raw action must not select another conversation as its sender. Automation
// has already been scoped and rewritten by the dispatcher.
func (h *Handlers) boundSessionAction(next ws.HandlerFunc) ws.HandlerFunc {
	return func(ctx context.Context, msg *ws.Message) (*ws.Message, error) {
		p, ok := mcpscope.PrincipalFromContext(ctx)
		if !ok || p.WorkspaceID == "" {
			return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeForbidden, "This action requires a task conversation.", nil)
		}
		var sender struct {
			TaskID    string `json:"sender_task_id"`
			SessionID string `json:"sender_session_id"`
		}
		if err := json.Unmarshal(msg.Payload, &sender); err != nil {
			return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeBadRequest, "Invalid request.", nil)
		}
		if sender.TaskID != p.CallerTaskID || (sender.SessionID != p.CallerSessionID && (msg.Action != ws.ActionMCPStopTask || sender.SessionID != "")) {
			return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeForbidden, "The sender must match the calling task session.", nil)
		}
		if !p.IsAutomation() && !h.currentSessionCaller(ctx, p) {
			return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeForbidden, "The calling session is no longer available in this workspace.", nil)
		}
		return next(ctx, msg)
	}
}

func (h *Handlers) currentSessionCaller(ctx context.Context, p mcpscope.Principal) bool {
	if h.taskSvc == nil {
		return false
	}
	session, err := h.taskSvc.GetTaskSession(ctx, p.CallerSessionID)
	if err != nil || session == nil || session.TaskID != p.CallerTaskID {
		return false
	}
	owner, err := h.taskSvc.GetTask(ctx, p.CallerTaskID)
	return err == nil && owner != nil && owner.WorkspaceID == p.WorkspaceID
}

type heldTaskStop struct {
	stopTaskRequest
	Sessions map[string]orchestrator.StopSessionIdentity
}

func (h *Handlers) stopSelection(ctx context.Context, target *models.Task) (orchestrator.ReviewedTaskStop, []wf.HoldObject, error) {
	review := orchestrator.ReviewedTaskStop{TaskID: target.ID, WorkspaceID: target.WorkspaceID, ParentID: target.ParentID, Title: target.Title, Sessions: map[string]orchestrator.StopSessionIdentity{}}
	sessions, err := h.taskSvc.ListTaskSessions(ctx, target.ID)
	if err != nil {
		return review, nil, err
	}
	affected := []wf.HoldObject{{Kind: "task", ID: target.ID, Name: target.Title}}
	for _, session := range sessions {
		if !models.IsTaskLookupActiveSessionState(session.State) {
			continue
		}
		if session.QueueIncarnationID == "" || session.TaskID != target.ID {
			return review, nil, errors.New("session identity unavailable")
		}
		turn, err := h.taskSvc.GetActiveTurn(ctx, session.ID)
		if err != nil {
			return review, nil, err
		}
		turnID := ""
		if turn != nil {
			turnID = turn.ID
		}
		review.Sessions[session.ID] = orchestrator.StopIdentity(session, turnID)
		affected = append(affected, wf.HoldObject{Kind: "task_session", ID: session.ID, Name: session.Name})
	}
	tail := affected[1:]
	sort.Slice(tail, func(i, j int) bool { return tail[i].ID < tail[j].ID })
	return review, affected, nil
}

func (h *Handlers) reviewChildStop(ctx context.Context, msg *ws.Message, req stopTaskRequest, target *models.Task) (*ws.Message, error) {
	p, ok := mcpscope.PrincipalFromContext(ctx)
	if !ok {
		return h.stopChild(ctx, msg, target.ID)
	}
	if target.WorkspaceID != p.WorkspaceID || h.taskSvc == nil || h.taskSvc.AuthorizeTaskScope(ctx, target.ID, authz.ScopeSessionControl) != nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeForbidden, "You need permission to stop sessions in this workspace.", nil)
	}
	if !holdsInteractiveSurface(p.Surface) {
		return h.stopChild(ctx, msg, target.ID)
	}
	review, affected, err := h.stopSelection(ctx, target)
	if err != nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeUnavailable, "Could not verify active sessions.", nil)
	}
	if hold, _ := ctx.Value(holdConfirmedKey{}).(*wf.AssistantHold); hold != nil {
		var saved heldTaskStop
		if json.Unmarshal(hold.Payload, &saved) != nil || len(hold.Affected) == 0 || hold.Affected[0] != affected[0] || !maps.Equal(saved.Sessions, review.Sessions) {
			return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeConflict, "The child task or its active sessions changed. Review the stop again.", nil)
		}
		return h.stopChild(orchestrator.WithReviewedTaskStop(ctx, review), msg, target.ID)
	}
	if len(review.Sessions) == 0 {
		return ws.NewResponse(msg.ID, msg.Action, map[string]any{keyTaskID: target.ID, stopTaskStatusKey: orchestrator.CoordinatorTaskStopStatusNotRunning})
	}
	stored := *msg
	stored.Payload, err = json.Marshal(heldTaskStop{stopTaskRequest: req, Sessions: review.Sessions})
	if err != nil {
		return nil, err
	}
	return h.storeAssistantHold(ctx, &stored, p, irreversibleActions[msg.Action], affected)
}

// Questions and timeouts can pause the caller. Neither action may choose a
// different task or session, even when the request omits its task ID.
func (h *Handlers) boundClarification(next ws.HandlerFunc) ws.HandlerFunc {
	return func(ctx context.Context, msg *ws.Message) (*ws.Message, error) {
		var owner struct {
			TaskID    string `json:"task_id"`
			SessionID string `json:"session_id"`
		}
		if err := json.Unmarshal(msg.Payload, &owner); err != nil {
			return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeBadRequest, "Invalid clarification request.", nil)
		}
		p, ok := mcpscope.PrincipalFromContext(ctx)
		if !ok || p.WorkspaceID == "" || owner.SessionID != p.CallerSessionID || (owner.TaskID != "" && owner.TaskID != p.CallerTaskID) || !h.currentSessionCaller(ctx, p) {
			return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeForbidden, "Clarifications must belong to the calling session.", nil)
		}
		return next(ctx, msg)
	}
}
