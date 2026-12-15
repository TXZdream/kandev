package handlers

import (
	"context"
	"encoding/json"
	"errors"

	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/task/contract"
	wf "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

func taskArtifactDeletion(action string) bool {
	return action == ws.ActionMCPDeleteTaskPlan || action == ws.ActionMCPDeleteWalkthrough || action == ws.ActionTaskWalkthroughDelete
}

func (h *Handlers) holdTaskArtifactDelete(ctx context.Context, msg *ws.Message, p mcpscope.Principal) (*ws.Message, error) {
	id, response, err := parseTaskIDPayload(msg)
	if response != nil || err != nil {
		return response, err
	}
	if id == "" || p.WorkspaceID == "" || h.taskSvc == nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "A task in this workspace is required", nil)
	}
	task, err := h.taskSvc.GetTask(ctx, id)
	if err != nil || task == nil || task.WorkspaceID != p.WorkspaceID {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeNotFound, "Task unavailable in this workspace", nil)
	}
	target, object := h.reviewTaskArtifact(ctx, msg.Action, id)
	if target.ID == "" || target.UpdatedAt.IsZero() {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeNotFound, "Requested item unavailable for this task", nil)
	}
	target.WorkspaceID = p.WorkspaceID
	target.TaskID = id
	stored := *msg
	stored.Payload, err = json.Marshal(target)
	if err != nil {
		return nil, err
	}
	affected := []wf.HoldObject{object, {Kind: "task", ID: id, Name: task.Title}}
	return h.storeAssistantHold(ctx, &stored, p, irreversibleActions[msg.Action], affected)
}

func (h *Handlers) reviewTaskArtifact(ctx context.Context, action, id string) (contract.ReviewedTaskDeletion, wf.HoldObject) {
	var target contract.ReviewedTaskDeletion
	var object wf.HoldObject
	if action == ws.ActionMCPDeleteTaskPlan {
		if h.planService == nil {
			return target, object
		}
		if row, err := h.planService.GetPlan(ctx, id); err == nil && row != nil {
			target.ID, target.UpdatedAt = row.ID, row.UpdatedAt
			target.WriteVersion, target.CommentsRevision = row.WriteVersion, row.CommentsRevision
			object = wf.HoldObject{Kind: "task_plan", ID: row.ID, Name: row.Title}
		}
	} else if h.walkthroughService != nil {
		if row, err := h.walkthroughService.GetWalkthrough(ctx, id); err == nil && row != nil {
			target.ID, target.UpdatedAt = row.ID, row.UpdatedAt
			object = wf.HoldObject{Kind: "walkthrough", ID: row.ID, Name: row.Title}
		}
	}
	return target, object
}

func restoreTaskArtifactDelete(ctx context.Context, hold *wf.AssistantHold) (context.Context, json.RawMessage, error) {
	var target contract.ReviewedTaskDeletion
	if json.Unmarshal(hold.Payload, &target) != nil || target.WorkspaceID != hold.WorkspaceID || target.WorkspaceID == "" || target.TaskID == "" || target.ID == "" || target.UpdatedAt.IsZero() {
		return ctx, nil, errors.New("deletion requires a current confirmation")
	}
	return contract.WithReviewedTaskDeletion(ctx, target), hold.Payload, nil
}
