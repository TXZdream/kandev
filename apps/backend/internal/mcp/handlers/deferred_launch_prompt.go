package handlers

import (
	"errors"

	"go.uber.org/zap"

	taskrepo "github.com/kandev/kandev/internal/task/repository/sqlite"
	"github.com/kandev/kandev/internal/task/service"
	ws "github.com/kandev/kandev/pkg/websocket"
)

func (h *Handlers) deferredLaunchError(msg *ws.Message, taskID string, err error) *ws.Message {
	switch {
	case errors.Is(err, service.ErrDeferredLaunchPromptEmpty):
		return wsError(msg.ID, msg.Action, ws.ErrorCodeValidation,
			"deferred_launch_prompt must not be empty")
	case errors.Is(err, service.ErrDeferredLaunchAlreadyStarted):
		return wsError(msg.ID, msg.Action, ws.ErrorCodeConflict,
			"task has already started, so its deferred launch prompt no longer applies — "+
				"send the new context with message_task_kandev instead")
	case errors.Is(err, service.ErrNoPendingDeferredLaunch):
		return wsError(msg.ID, msg.Action, ws.ErrorCodeConflict,
			"task has no pending deferred launch to update — it was never created with "+
				"blocked_by + start_agent, or its launch has already fired")
	case errors.Is(err, taskrepo.ErrTaskNotFound):
		return wsError(msg.ID, msg.Action, ws.ErrorCodeNotFound, "task not found")
	}
	h.logger.Error("failed to update deferred launch prompt",
		zap.String("task_id", taskID), zap.Error(err))
	return wsError(msg.ID, msg.Action, ws.ErrorCodeInternalError,
		"Failed to update deferred launch prompt")
}
