package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"go.uber.org/zap"

	"github.com/kandev/kandev/internal/auth/authn"
	"github.com/kandev/kandev/internal/authz"
	mcpprofile "github.com/kandev/kandev/internal/mcp/profile"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/task/service"
	workflowmodels "github.com/kandev/kandev/internal/workflow/models"
	"github.com/kandev/kandev/internal/workflow/signalmetrics"
	ws "github.com/kandev/kandev/pkg/websocket"
)

// holdTarget names the payload field that identifies the object an
// irreversible action affects.
type holdTarget struct {
	field string
	kind  string
}

var holdTargets = map[string]holdTarget{
	ws.ActionMCPDeleteWorkflow:        {field: "workflow_id", kind: "workflow"},
	ws.ActionMCPDeleteWorkflowStep:    {field: "step_id", kind: "workflow_step"},
	ws.ActionMCPDeleteAgentProfile:    {field: "profile_id", kind: "agent_profile"},
	ws.ActionMCPDeleteExecutorProfile: {field: "profile_id", kind: "executor_profile"},
}

// maxHoldResultBytes bounds the tool result echoed back to the agent.
const maxHoldResultBytes = 4000

type holdConfirmedKey struct{}

// holdsInteractiveSurface reports whether a principal is a conversation the
// user attends, where an irreversible action waits for the user.
func holdsInteractiveSurface(surface mcpprofile.Surface) bool {
	switch surface {
	case mcpprofile.SurfaceKanbanTask, mcpprofile.SurfaceOfficeTask, mcpprofile.SurfaceConfiguration:
		return true
	}
	return false
}

// holdIrreversible stores an irreversible call from an attended conversation
// and answers the agent that the user must confirm it. It returns nil when
// the call runs now.
func (h *Handlers) holdIrreversible(ctx context.Context, msg *ws.Message) (*ws.Message, error) {
	// These handlers build previews after validating their typed requests.
	switch msg.Action {
	case ws.ActionMCPLinkColumnAutomation:
		return nil, nil // The typed handler validates the target before storing a hold.
	case ws.ActionMCPTransferTask:
		return h.holdTransfer(ctx, msg)
	case ws.ActionMCPSpawnSession, ws.ActionMCPStopTask, ws.ActionMCPCreateCanvas, ws.ActionMCPPublishCanvas, ws.ActionMCPCreateWorkflow, ws.ActionMCPImportWorkflow, ws.ActionMCPDeleteTask:
		return nil, nil
	}
	if isReviewAutomation(msg.Action) {
		return h.holdReviewAutomation(ctx, msg)
	}
	if msg.Action == ws.ActionMCPCreateAutomation {
		return h.holdAutomationCreation(ctx, msg)
	}
	if isReviewLinkAction(msg.Action) {
		return h.holdReviewLink(ctx, msg)
	}
	if isSourceAction(msg.Action) {
		return h.holdWorkspaceSources(ctx, msg)
	}
	if ctx.Value(holdConfirmedKey{}) != nil {
		return nil, nil
	}
	principal, ok := mcpscope.PrincipalFromContext(ctx)
	if !ok || !holdsInteractiveSurface(principal.Surface) {
		return nil, nil
	}
	return h.holdInteractiveMutation(ctx, msg, principal)
}

func (h *Handlers) holdInteractiveMutation(ctx context.Context, msg *ws.Message, principal mcpscope.Principal) (*ws.Message, error) {
	if taskArtifactDeletion(msg.Action) {
		return h.holdTaskArtifactDelete(ctx, msg, principal)
	}
	if msg.Action == ws.ActionMCPCreateSharedPrompt || msg.Action == ws.ActionMCPUpdateSharedPrompt {
		return h.holdSharedPrompt(ctx, msg, principal)
	}
	if msg.Action == ws.ActionMCPArchiveTask {
		return h.holdTaskArchive(ctx, msg, principal)
	}
	if msg.Action == ws.ActionMCPCreateExecutorProfile || msg.Action == ws.ActionMCPUpdateExecutorProfile {
		return h.holdExecutorChange(ctx, msg, principal)
	}
	return h.storeAssistantHold(ctx, msg, principal, irreversibleActions[msg.Action], h.holdAffected(ctx, msg))
}

func (h *Handlers) storeAssistantHold(ctx context.Context, msg *ws.Message, principal mcpscope.Principal, summary string, affected []workflowmodels.HoldObject) (*ws.Message, error) {
	if h.workflowSvc == nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeInternalError, "assistant confirmation is unavailable", nil)
	}
	hold := &workflowmodels.AssistantHold{
		ID:          uuid.New().String(),
		WorkspaceID: principal.WorkspaceID,
		SessionID:   principal.CallerSessionID,
		TaskID:      principal.CallerTaskID,
		Surface:     string(principal.Surface),
		Action:      msg.Action,
		Payload:     msg.Payload,
		Summary:     summary,
		Affected:    affected,
		CreatedAt:   time.Now().UTC(),
	}
	if hold.WorkspaceID == "" {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeForbidden, "this action needs a workspace to be confirmed in", nil)
	}
	if err := h.workflowSvc.CreateHold(ctx, hold); err != nil {
		h.logger.Error("failed to hold irreversible action", zap.String("action", msg.Action), zap.Error(err))
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeInternalError, "Failed to ask the user to confirm this action", nil)
	}
	signalmetrics.RecordHold(hold.Action, workflowmodels.HoldStatusHeld)
	const notice = "Kandev cannot undo this action. Wait for the user to confirm it. " +
		"Do not retry it. You will receive the outcome as a message."
	return ws.NewResponse(msg.ID, msg.Action, map[string]interface{}{
		"text":    notice,
		"status":  "awaiting_user_confirmation",
		"hold_id": hold.ID,
		"message": notice,
	})
}

func (h *Handlers) holdAffected(ctx context.Context, msg *ws.Message) []workflowmodels.HoldObject {
	if h.workflowSvc == nil {
		return nil
	}
	target, ok := holdTargets[msg.Action]
	if !ok {
		return []workflowmodels.HoldObject{}
	}
	id, err := unmarshalStringField(msg.Payload, target.field)
	if err != nil || id == "" {
		return []workflowmodels.HoldObject{}
	}
	return []workflowmodels.HoldObject{{Kind: target.kind, ID: id, Name: h.holdObjectName(ctx, target.kind, id)}}
}

// holdObjectName resolves a display name for the confirmation card. A lookup
// failure leaves the name empty; the card then shows the ID.
func (h *Handlers) holdObjectName(ctx context.Context, kind, id string) string {
	switch kind {
	case "executor_profile":
		if h.taskSvc != nil {
			if p, err := h.taskSvc.GetExecutorProfile(ctx, id); err == nil && p != nil {
				return p.Name
			}
		}
	case "workflow":
		if workflow, err := h.workflowSvc.GetWorkflow(ctx, id); err == nil && workflow != nil {
			return workflow.Name
		}
	case "workflow_step":
		if step, err := h.workflowSvc.GetStep(ctx, id); err == nil && step != nil {
			return step.Name
		}
	}
	return ""
}

// ConfirmHold executes a held action exactly once with its stored arguments
// and delivers the outcome to the conversation that asked for it. Confirming
// a hold that is no longer open returns it unchanged.
func (h *Handlers) ConfirmHold(ctx context.Context, workspaceID, holdID string) (*workflowmodels.AssistantHold, error) {
	hold, err := h.visibleHold(ctx, workspaceID, holdID)
	if err != nil {
		return nil, err
	}
	claimed, moved, err := h.workflowSvc.TransitionHold(ctx, hold.ID, workflowmodels.HoldStatusHeld,
		workflowmodels.HoldStatusExecuting, holdResolver(ctx), "")
	if err != nil || !moved {
		return claimed, err
	}
	signalmetrics.ObserveConfirmation(claimed.CreatedAt)
	// Once claimed, both the action and its outcome belong to the conversation.
	ctx = context.WithoutCancel(ctx)
	result, execErr := h.executeHold(ctx, claimed)
	final, errText := workflowmodels.HoldStatusConfirmed, ""
	if execErr != nil {
		final, errText = workflowmodels.HoldStatusFailed, execErr.Error()
	}
	done, moved, err := h.workflowSvc.TransitionHold(ctx, hold.ID, workflowmodels.HoldStatusExecuting, final, "", errText)
	if err != nil {
		return nil, err
	}
	if !moved {
		return done, nil
	}
	signalmetrics.RecordHold(done.Action, final)
	h.deliverHoldOutcome(ctx, done, holdOutcomeMessage(done, result))
	return done, nil
}

// CancelHold discards a held action and tells the conversation it was not
// performed. Cancelling a hold that is no longer open returns it unchanged.
func (h *Handlers) CancelHold(ctx context.Context, workspaceID, holdID string) (*workflowmodels.AssistantHold, error) {
	hold, err := h.visibleHold(ctx, workspaceID, holdID)
	if err != nil {
		return nil, err
	}
	cancelled, moved, err := h.workflowSvc.TransitionHold(ctx, hold.ID, workflowmodels.HoldStatusHeld,
		workflowmodels.HoldStatusCancelled, holdResolver(ctx), "")
	if err != nil || !moved {
		return cancelled, err
	}
	signalmetrics.RecordHold(cancelled.Action, workflowmodels.HoldStatusCancelled)
	h.deliverHoldOutcome(ctx, cancelled, holdOutcomeMessage(cancelled, nil))
	return cancelled, nil
}

func (h *Handlers) visibleHold(ctx context.Context, workspaceID, holdID string) (*workflowmodels.AssistantHold, error) {
	if h.workflowSvc == nil {
		return nil, workflowmodels.ErrHoldNotFound
	}
	hold, err := h.workflowSvc.GetHold(ctx, holdID)
	if err != nil {
		return nil, err
	}
	if hold.WorkspaceID != workspaceID {
		return nil, workflowmodels.ErrHoldNotFound
	}
	// Both decisions send a new message to the original conversation.
	if user, ok := authn.IdentityFromContext(ctx); ok && !user.Synthetic && hold.Status == workflowmodels.HoldStatusHeld {
		if h.taskSvc == nil || h.taskSvc.AuthorizeWorkspaceScope(ctx, workspaceID, authz.ScopeSessionPrompt) != nil {
			return nil, workflowmodels.ErrHoldDecisionForbidden
		}
	}
	return hold, nil
}

func holdResolver(ctx context.Context) string {
	if identity, ok := authn.IdentityFromContext(ctx); ok {
		return identity.UserID
	}
	return ""
}

// executeHold runs the stored call through the guarded dispatcher as the
// originating conversation, with the confirming user's identity. Handler
// authorization therefore applies to the current state, not the state at
// hold time.
func (h *Handlers) executeHold(ctx context.Context, hold *workflowmodels.AssistantHold) (json.RawMessage, error) {
	if h.holdDispatcher == nil {
		return nil, errors.New("assistant actions are not available")
	}
	ctx = mcpscope.WithPrincipal(ctx, mcpscope.Principal{
		WorkspaceID:     hold.WorkspaceID,
		CallerTaskID:    hold.TaskID,
		CallerSessionID: hold.SessionID,
		Surface:         mcpprofile.Surface(hold.Surface),
	})
	ctx = context.WithValue(ctx, holdConfirmedKey{}, hold)
	ctx, payload, err := restoreHeldCall(ctx, hold)
	if err != nil {
		return nil, err
	}
	response, err := h.holdDispatcher.Dispatch(ctx, &ws.Message{
		ID: hold.ID, Type: ws.MessageTypeRequest, Action: hold.Action, Payload: payload, Timestamp: time.Now().UTC(),
	})
	if err != nil {
		return nil, err
	}
	if response == nil {
		return nil, nil
	}
	if response.Type == ws.MessageTypeError {
		return nil, holdFailure(hold, response)
	}
	switch hold.Action {
	case ws.ActionMCPCreateCanvas, ws.ActionMCPPublishCanvas:
		return canvasOutcome(response.Payload), nil
	case ws.ActionMCPTransferTask, ws.ActionMCPUpdateTaskChangeRequestAutomation, ws.ActionMCPUpdateTaskPRAutomation, ws.ActionMCPUpdateTaskMRAutomation:
		return nil, nil
	case ws.ActionMCPCreateSharedPrompt, ws.ActionMCPUpdateSharedPrompt, ws.ActionMCPAddWorkspaceSources, ws.ActionMCPUpdateSettings, ws.ActionMCPUpdateMcpConfig, ws.ActionMCPUpdateAgentProfile, ws.ActionMCPUpdateAgent:
		return nil, nil
	case ws.ActionMCPCreateWorkflow, ws.ActionMCPCreateExecutorProfile, ws.ActionMCPUpdateExecutorProfile, ws.ActionMCPCreateAgentProfile, ws.ActionMCPCreateAutomation:
		// Configuration responses can include scripts, prompts and secrets.
		var result struct {
			ID   string `json:"id"`
			Name string `json:"name"`
		}
		if err := json.Unmarshal(response.Payload, &result); err != nil {
			return nil, nil
		}
		return json.Marshal(result)
	}
	return response.Payload, nil
}

func holdOutcomeMessage(hold *workflowmodels.AssistantHold, result json.RawMessage) string {
	subject := holdSubject(hold)
	switch hold.Status {
	case workflowmodels.HoldStatusConfirmed:
		text := fmt.Sprintf("[Kandev] The user confirmed: %s. It is done.", subject)
		if len(result) > 0 && len(result) <= maxHoldResultBytes {
			text += "\nResult: " + string(result)
		}
		return text
	case workflowmodels.HoldStatusFailed:
		return fmt.Sprintf("[Kandev] The user confirmed: %s, but it failed: %s", subject, hold.Error)
	default:
		return fmt.Sprintf("[Kandev] The user cancelled: %s. It was not performed; do not retry it unless the user asks.", subject)
	}
}

func holdSubject(hold *workflowmodels.AssistantHold) string {
	subject := hold.Summary
	if isSourceAction(hold.Action) {
		return subject + " (" + hold.ID + ")"
	}
	for _, object := range hold.Affected {
		name := object.Name
		if name == "" {
			name = object.ID
		}
		subject += fmt.Sprintf(" %q", name)
	}
	return subject
}

// deliverHoldOutcome queues the outcome as the conversation's next message,
// so it reaches the agent whether the session is idle, running, or ended.
func (h *Handlers) deliverHoldOutcome(ctx context.Context, hold *workflowmodels.AssistantHold, text string) {
	if h.messageQueue == nil || hold == nil {
		return
	}
	if _, err := h.messageQueue.QueueMessage(context.WithoutCancel(ctx), hold.SessionID, hold.TaskID, text, "",
		hold.ResolvedBy, false, nil); err != nil {
		h.logger.Warn("failed to deliver held action outcome", zap.String("hold_id", hold.ID), zap.Error(err))
	}
}

// Archive can stop running sessions and release a managed worktree. Restoring
// the task row does not restore those resources.
func (h *Handlers) holdTaskArchive(ctx context.Context, msg *ws.Message, principal mcpscope.Principal) (*ws.Message, error) {
	id, err := unmarshalStringField(msg.Payload, "task_id")
	if err != nil || id == "" {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "task_id is required", nil)
	}
	if h.taskSvc == nil || h.handoffSvc == nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeInternalError, "Task archive is unavailable", nil)
	}
	task, err := h.taskSvc.GetTask(ctx, id)
	if err != nil || task == nil || task.WorkspaceID != principal.WorkspaceID {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeNotFound, "Task unavailable in this workspace", nil)
	}
	if task.ArchivedAt != nil {
		return ws.NewResponse(msg.ID, msg.Action, map[string]bool{keySuccess: true, keyAlreadyArchived: true})
	}
	return h.storeAssistantHold(ctx, msg, principal, irreversibleActions[msg.Action], []workflowmodels.HoldObject{{Kind: "task", ID: task.ID, Name: task.Title}})
}

func (h *Handlers) archiveTaskInScope(ctx context.Context, taskID string) (*service.CascadeOutcome, error) {
	if ctx.Value(holdConfirmedKey{}) == nil {
		return h.handoffSvc.ArchiveTaskTree(ctx, taskID, false)
	}
	principal, ok := mcpscope.PrincipalFromContext(ctx)
	return h.handoffSvc.ArchiveTaskTreeForExternalManagement(ctx, taskID, false, func(_ context.Context, id, workspaceID string) error {
		if !ok || id != taskID || workspaceID != principal.WorkspaceID {
			return errors.New("archive target moved outside the confirmed workspace")
		}
		return nil
	})
}

func holdFailure(hold *workflowmodels.AssistantHold, response *ws.Message) error {
	if hold.Action == ws.ActionMCPMessageTask {
		return errors.New("could not confirm interrupt delivery, check the child session and queue before retrying")
	}
	if hold.Action == ws.ActionMCPSpawnSession {
		return errors.New("session launch failed, check the task and agent profile before retrying")
	}
	if hold.Action == ws.ActionMCPImportWorkflow {
		return errors.New("check current workflow names before retrying the import")
	}
	if isReviewAutomation(hold.Action) {
		return errors.New("review automation could not be applied in full, check current settings on each provider before retrying")
	}
	if isReviewLinkAction(hold.Action) {
		return errors.New("review link change failed, check the task’s current links before retrying")
	}
	if isSourceAction(hold.Action) {
		return errors.New("workspace sources could not be attached, check the target and access before retrying")
	}
	if isSettingsFailure(hold) {
		return errors.New("configuration change failed, check your permissions and the latest configuration")
	}
	var payload struct {
		Message string `json:"message"`
	}
	if json.Unmarshal(response.Payload, &payload) != nil || payload.Message == "" {
		payload.Message = "the action failed"
	}
	return errors.New(payload.Message)
}

func isSettingsFailure(hold *workflowmodels.AssistantHold) bool {
	return isProfileHold(hold) || isPromptHold(hold) || isAutomationHold(hold) || hold.Action == ws.ActionMCPUpdateSettings
}
