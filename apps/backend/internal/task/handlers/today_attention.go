package handlers

import (
	"net/http"

	"github.com/gin-gonic/gin"
)

func (h *TaskHandlers) httpTodayAttentionTasks(c *gin.Context) {
	ids, err := h.service.ListTodayAttentionTaskIDs(c.Request.Context(), c.Param("id"))
	if err != nil {
		handleNotFound(c, h.logger, err, "tasks not found")
		return
	}
	c.JSON(http.StatusOK, gin.H{"task_ids": ids})
}
