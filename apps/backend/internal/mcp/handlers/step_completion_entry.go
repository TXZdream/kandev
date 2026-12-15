package handlers

import (
	"context"
	"errors"
	"strings"

	"go.uber.org/zap"

	"github.com/kandev/kandev/internal/authz"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/task/models"
	taskrepo "github.com/kandev/kandev/internal/task/repository/sqlite"
	ws "github.com/kandev/kandev/pkg/websocket"
)

// stepCompletionLaunch identifies the immutable source captured at backend
// admission: the turn that launched, its step, and its workflow entry.
type stepCompletionLaunch struct {
	StepID string
	Entry  *int64
	TurnID string
}

func (h *Handlers) stepCompletionLaunchStep(ctx context.Context, sessionID, fallback string) (stepCompletionLaunch, error) {
	reader, ok := h.sessionRepo.(stepCompletionTurnReader)
	if !ok {
		return stepCompletionLaunch{StepID: fallback}, nil
	}
	turns, err := reader.ListTurnsBySession(ctx, sessionID)
	if err != nil {
		return stepCompletionLaunch{}, err
	}
	if len(turns) == 0 {
		return stepCompletionLaunch{StepID: fallback}, nil
	}
	latest := turns[len(turns)-1]
	if latest == nil {
		return stepCompletionLaunch{}, errors.New("latest turn is missing")
	}
	stepID := models.StringFromAny(latest.Metadata[models.TurnMetaKeyWorkflowStepIDAtStart])
	if stepID == "" {
		return stepCompletionLaunch{}, errors.New("latest turn has no workflow-step stamp")
	}
	entry := int64(0)
	if raw, present := latest.Metadata[models.TurnMetaKeyWorkflowStepTransitionIDAtStart]; present {
		var valid bool
		entry, valid = models.WorkflowEntryIDFromAny(raw)
		if !valid {
			return stepCompletionLaunch{}, errors.New("latest turn has an invalid workflow-entry stamp")
		}
	}
	return stepCompletionLaunch{StepID: stepID, Entry: &entry, TurnID: latest.ID}, nil
}

type stepCompletionEntryClaimer interface {
	ClaimStepCompletionSignal(context.Context, string, string, models.PendingStepCompletionSignal) (models.PendingStepCompletionSignal, bool, error)
}

func (h *Handlers) claimStepCompletionSignal(ctx context.Context, taskID, sessionID, stepID string, signal models.PendingStepCompletionSignal) (models.PendingStepCompletionSignal, bool, error) {
	if claimer, ok := h.sessionRepo.(stepCompletionEntryClaimer); ok {
		return claimer.ClaimStepCompletionSignal(ctx, taskID, sessionID, signal)
	}
	if signal.WorkflowStepTransitionID != nil {
		return signal, false, errors.New("entry-aware completion claim is unavailable")
	}
	if claimer, ok := h.sessionRepo.(stepCompletionSignalClaimer); ok {
		stored, err := claimer.SetSessionMetadataKeyIfAbsentOrDifferentStepIfTaskAtStep(ctx, taskID, sessionID, models.SessionMetaKeyPendingStepCompletion, stepID, signal)
		return signal, stored, err
	}
	stored, err := h.sessionRepo.SetSessionMetadataKeyIfAbsentOrDifferentStep(ctx, sessionID, models.SessionMetaKeyPendingStepCompletion, stepID, signal)
	return signal, stored, err
}

func (h *Handlers) handleDuplicateStepComplete(
	ctx context.Context,
	msg *ws.Message,
	taskID, sessionID, stepID string,
	session *models.TaskSession,
	claimed models.PendingStepCompletionSignal,
) (*ws.Message, error) {
	// If the initial snapshot already contained this source's signal, this is a
	// retry after a possible publish failure and the event must be re-published
	// while the session waits. If the initial snapshot was empty, another
	// concurrent request won the claim and will publish the event itself.
	existing, ok := models.LoadPendingStepSignal(session.Metadata)
	if ok && existing.StepID == stepID && sameCompletionSource(existing, claimed) && session.State == models.TaskSessionStateWaitingForInput {
		if errMsg, err := h.publishStepCompletionEvent(ctx, msg, taskID, sessionID, stepID, existing); errMsg != nil {
			return errMsg, err
		}
	}
	receipt, pending := h.stepCompletionReceiptForClaim(ctx, sessionID, claimed)
	response := map[string]interface{}{
		"accepted":    false,
		mcpReasonKey:  "already_signaled",
		"step_id":     claimed.StepID,
		"signaled_at": claimed.SignaledAt,
		"signal_id":   claimed.SignalID,
		"source":      stepCompletionSignalSource(sessionID, claimed),
		"outcome":     stepCompletionReceiptOutcome(receipt, pending),
	}
	if transition := stepCompletionTransitionProof(receipt); transition != nil {
		response["transition"] = transition
	}
	if current := h.stepCompletionCurrent(ctx, taskID, nil); current != nil {
		response["current"] = current
	}
	return ws.NewResponse(msg.ID, msg.Action, response)
}

// sameCompletionSource preserves entry-only deduplication for legacy signals
// while requiring exact identity once either side minted a signal ID.
func sameCompletionSource(a, b models.PendingStepCompletionSignal) bool {
	if a.SignalID != "" && b.SignalID != "" {
		return a.SignalID == b.SignalID
	}
	return sameCompletionEntry(a, b) && a.SourceTurnID == b.SourceTurnID
}

func sameCompletionEntry(a, b models.PendingStepCompletionSignal) bool {
	if a.WorkflowStepTransitionID == nil || b.WorkflowStepTransitionID == nil {
		return a.WorkflowStepTransitionID == nil && b.WorkflowStepTransitionID == nil
	}
	return *a.WorkflowStepTransitionID == *b.WorkflowStepTransitionID
}

// resolveStepCompleteTarget loads the session + task the signal applies to
// and runs the up-front validation (ownership, terminal-state guard,
// workflow-step presence). Returns a populated session+task pair on success,
// or a ready-to-send WS error envelope (and its marshal error if any) on
// any failed precondition.
func (h *Handlers) resolveStepCompleteTarget(
	ctx context.Context, msg *ws.Message, taskID, sessionID string,
) (*models.TaskSession, *models.Task, *ws.Message, error) {
	principal, ok := mcpscope.PrincipalFromContext(ctx)
	if !ok || principal.CallerTaskID != taskID || principal.CallerSessionID != sessionID || principal.WorkspaceID == "" {
		response, err := ws.NewError(msg.ID, msg.Action, ws.ErrorCodeForbidden, "Only the current task session can report its stage complete.", nil)
		return nil, nil, response, err
	}
	session, err := h.sessionRepo.GetTaskSession(ctx, sessionID)
	if err != nil {
		// Session repo has no exported not-found sentinel; classify by
		// substring and treat anything else as transient so the agent
		// retries instead of abandoning the session.
		if strings.Contains(err.Error(), "not found") {
			errMsg, mErr := ws.NewError(msg.ID, msg.Action, ws.ErrorCodeNotFound, "session not found", nil)
			return nil, nil, errMsg, mErr
		}
		h.logger.Error("step_complete: failed to load session",
			zap.String("session_id", sessionID), zap.Error(err))
		errMsg, mErr := ws.NewError(msg.ID, msg.Action, ws.ErrorCodeInternalError, "failed to load session", nil)
		return nil, nil, errMsg, mErr
	}
	if session.TaskID != taskID {
		errMsg, mErr := ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "session does not belong to task", nil)
		return nil, nil, errMsg, mErr
	}

	task, err := h.taskSvc.GetTask(ctx, taskID)
	if err != nil {
		// Task repo exports ErrTaskNotFound; anything else is a transient
		// load failure that the agent should retry rather than interpret
		// as "task gone".
		if errors.Is(err, taskrepo.ErrTaskNotFound) {
			errMsg, mErr := ws.NewError(msg.ID, msg.Action, ws.ErrorCodeNotFound, "task not found", nil)
			return nil, nil, errMsg, mErr
		}
		h.logger.Error("step_complete: failed to load task",
			zap.String("task_id", taskID), zap.Error(err))
		errMsg, mErr := ws.NewError(msg.ID, msg.Action, ws.ErrorCodeInternalError, "failed to load task", nil)
		return nil, nil, errMsg, mErr
	}
	if task.WorkspaceID != principal.WorkspaceID || h.taskSvc.AuthorizeTaskScope(ctx, task.ID, authz.ScopeTaskWrite) != nil {
		response, err := ws.NewError(msg.ID, msg.Action, ws.ErrorCodeForbidden, "Reporting stage completion requires task write access in this workspace.", nil)
		return nil, nil, response, err
	}
	if task.WorkflowStepID == "" {
		errMsg, mErr := ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "task has no current workflow step", nil)
		return nil, nil, errMsg, mErr
	}
	return session, task, nil, nil
}
