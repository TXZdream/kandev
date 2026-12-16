package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"

	"github.com/gin-gonic/gin"
	"go.uber.org/zap"

	"github.com/kandev/kandev/internal/events"
	taskservice "github.com/kandev/kandev/internal/task/service"
	"github.com/kandev/kandev/internal/workflow/controller"
	"github.com/kandev/kandev/internal/workflow/models"
)

func (h *Handlers) registerChangeRoutes(api *gin.RouterGroup) {
	api.GET("/workspaces/:id/changes", h.httpListChanges)
	api.GET("/workspaces/:id/change-history", h.httpListHistory)
	api.POST("/workspaces/:id/changes/:changeId/undo", h.httpUndoChange)
}

func (h *Handlers) httpListChanges(c *gin.Context) {
	limit, _ := strconv.Atoi(c.Query("limit"))
	changes, err := h.controller.ListChanges(c.Request.Context(), c.Param("id"), models.ChangeListOptions{SessionID: c.Query("session_id"), Limit: limit})
	if err != nil {
		h.logger.Error("failed to list workspace changes", zap.Error(err))
		h.writeStepMutationError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"changes": changes})
}

func (h *Handlers) httpUndoChange(c *gin.Context) {
	ctx := c.Request.Context()
	change, err := h.controller.UndoChange(ctx, c.Param("id"), c.Param("changeId"))
	if err != nil {
		h.writeUndoError(c, err)
		return
	}
	h.publishUndoneResource(ctx, change)
	c.JSON(http.StatusOK, gin.H{"change": change})
}

func (h *Handlers) writeUndoError(c *gin.Context, err error) {
	var conflict *models.ChangeConflictError
	switch {
	case taskservice.IsForbidden(err):
		c.JSON(http.StatusForbidden, gin.H{"error": "You need permission to edit this item to undo the change."})
	case errors.As(err, &conflict):
		c.JSON(http.StatusConflict, gin.H{
			"error": conflict.Error(), "error_code": "change_conflict", "blocking_change": conflict.Blocking,
		})
	case errors.Is(err, models.ErrChangeNotFound):
		c.JSON(http.StatusNotFound, gin.H{"error": "Change not found"})
	case errors.Is(err, models.ErrChangeNotUndoable):
		c.JSON(http.StatusConflict, gin.H{"error": err.Error(), "error_code": "change_already_undone"})
	default:
		h.logger.Error("failed to undo workspace change", zap.Error(err))
		h.writeStepMutationError(c, err)
	}
}

// publishUndoneResource announces the resource an undo restored, so open
// boards refresh the same way they do after a direct edit.
func (h *Handlers) publishUndoneResource(ctx context.Context, change *models.WorkspaceChange) {
	switch change.Kind {
	case models.ChangeKindStepCreate:
		var removed models.WorkflowStep
		if json.Unmarshal(change.After, &removed) == nil {
			h.publishWorkflowStepEvent(ctx, events.WorkflowStepDeleted, &removed)
		}
		h.publishRestoredStart(ctx, change)
	case models.ChangeKindStepUpdate:
		if resp, err := h.controller.GetStep(ctx, change.ResourceID); err == nil {
			h.publishWorkflowStepEvent(ctx, events.WorkflowStepUpdated, resp.Step)
		}
		h.publishRestoredStart(ctx, change)
	case models.ChangeKindStepReorder:
		if resp, err := h.controller.ListStepsByWorkflow(ctx, controller.ListStepsRequest{WorkflowID: change.ContainerID}); err == nil {
			h.publishWorkflowStepEvents(ctx, events.WorkflowStepUpdated, resp.Steps)
		}
	}
}

func (h *Handlers) publishRestoredStart(ctx context.Context, change *models.WorkspaceChange) {
	var before controller.StepStartSnapshot
	if json.Unmarshal(change.Before, &before) != nil || before.PreviousStartID == "" {
		return
	}
	resp, err := h.controller.GetStep(ctx, before.PreviousStartID)
	if err == nil && resp.Step.WorkflowID == change.ContainerID {
		h.publishWorkflowStepEvent(ctx, events.WorkflowStepUpdated, resp.Step)
	}
}

func (h *Handlers) httpListHistory(c *gin.Context) {
	limit, _ := strconv.Atoi(c.Query("limit"))
	page, err := h.controller.ListHistory(c.Request.Context(), c.Param("id"), c.Query("before"), limit)
	if errors.Is(err, models.ErrChangeNotFound) {
		c.JSON(http.StatusNotFound, gin.H{"error": "History position not found"})
		return
	}
	if err != nil {
		h.writeStepMutationError(c, err)
		return
	}
	c.JSON(http.StatusOK, page)
}
