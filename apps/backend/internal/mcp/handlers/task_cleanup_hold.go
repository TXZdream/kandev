package handlers

import (
	"context"
	"errors"
	"slices"

	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/task/models"
	"github.com/kandev/kandev/internal/task/service"
	wf "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

func cleanupConsent(options service.DeleteTaskOptions) string {
	switch {
	case options.WorkspaceCleanup == models.WorkspaceCleanupRetain:
		return string(models.WorkspaceCleanupRetain)
	case options.AllowUnverifiedWorkspaceChanges:
		return "unverified"
	case options.DiscardWorktreeChanges:
		return "discard"
	default:
		return string(models.WorkspaceCleanupDelete)
	}
}

func (h *Handlers) reviewTaskCleanup(ctx context.Context, msg *ws.Message, taskID string, options service.DeleteTaskOptions) (*ws.Message, error) {
	p, ok := mcpscope.PrincipalFromContext(ctx)
	if !ok || !holdsInteractiveSurface(p.Surface) {
		return nil, nil
	}
	if h.handoffSvc == nil || h.taskSvc == nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeInternalError, "Task deletion is unavailable", nil)
	}
	task, err := h.taskSvc.GetTask(ctx, taskID)
	if err != nil || task == nil || task.WorkspaceID != p.WorkspaceID {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeNotFound, "Task unavailable in this workspace", nil)
	}
	objects := []wf.HoldObject{{Kind: "task", ID: task.ID, Name: task.Title}, {Kind: "task_cleanup", ID: cleanupConsent(options)}}
	if held, ok := ctx.Value(holdConfirmedKey{}).(*wf.AssistantHold); ok {
		if !slices.Equal(held.Affected, objects) {
			return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeConflict, "Task or cleanup options changed after preview", nil)
		}
		return nil, nil
	}
	return h.storeAssistantHold(ctx, msg, p, irreversibleActions[msg.Action], objects)
}

func (h *Handlers) deleteTaskInScope(ctx context.Context, taskID string, options service.DeleteTaskOptions) error {
	hold, ok := ctx.Value(holdConfirmedKey{}).(*wf.AssistantHold)
	if !ok {
		_, err := h.handoffSvc.DeleteTaskTreeWithOptions(ctx, taskID, false, options)
		return err
	}
	_, err := h.handoffSvc.DeleteTaskTreeWithOptionsForExternalManagement(ctx, taskID, false, options, func(_ context.Context, _, workspaceID string) error {
		if workspaceID != hold.WorkspaceID {
			return errors.New("task moved outside the confirmed workspace")
		}
		return nil
	})
	return err
}
