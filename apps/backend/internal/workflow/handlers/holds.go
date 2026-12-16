package handlers

import (
	"errors"
	"net/http"
	"strconv"

	"github.com/gin-gonic/gin"
	"go.uber.org/zap"

	"github.com/kandev/kandev/internal/workflow/models"
)

func (h *Handlers) registerHoldRoutes(api *gin.RouterGroup) {
	api.GET("/workspaces/:id/holds", h.httpListHolds)
	api.POST("/workspaces/:id/holds/:holdId/confirm", h.httpResolveHold(true))
	api.POST("/workspaces/:id/holds/:holdId/cancel", h.httpResolveHold(false))
}

func (h *Handlers) httpListHolds(c *gin.Context) {
	limit, _ := strconv.Atoi(c.Query("limit"))
	holds, err := h.controller.ListHolds(c.Request.Context(), c.Param("id"), models.HoldStatus(c.Query("status")), limit)
	if err != nil {
		h.logger.Error("failed to list assistant holds", zap.Error(err))
		h.writeStepMutationError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"holds": holds})
}

func (h *Handlers) httpResolveHold(confirm bool) gin.HandlerFunc {
	return func(c *gin.Context) {
		hold, err := h.controller.ResolveHold(c.Request.Context(), c.Param("id"), c.Param("holdId"), confirm)
		if errors.Is(err, models.ErrHoldDecisionForbidden) {
			c.JSON(http.StatusForbidden, gin.H{"error": err.Error()})
			return
		}
		if errors.Is(err, models.ErrHoldNotFound) {
			c.JSON(http.StatusNotFound, gin.H{"error": "Held action not found"})
			return
		}
		if err != nil {
			h.logger.Error("failed to resolve assistant hold", zap.Bool("confirm", confirm), zap.Error(err))
			h.writeStepMutationError(c, err)
			return
		}
		c.JSON(http.StatusOK, gin.H{"hold": hold})
	}
}
