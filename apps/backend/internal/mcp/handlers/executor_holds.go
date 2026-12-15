package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	workflowmodels "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

type heldExecutorChange struct {
	Request json.RawMessage
	Version time.Time
}

type confirmedExecutorVersionKey struct{}

func (h *Handlers) holdExecutorChange(ctx context.Context, msg *ws.Message, principal mcpscope.Principal) (*ws.Message, error) {
	var req struct {
		Name       string            `json:"name"`
		ExecutorID string            `json:"executor_id"`
		ProfileID  string            `json:"profile_id"`
		Config     map[string]string `json:"config"`
	}
	if msg.ParsePayload(&req) != nil || rejectOperatorConfigKeys(req.Config) != nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "invalid executor profile change", nil)
	}
	var target workflowmodels.HoldObject
	var version time.Time
	if msg.Action == ws.ActionMCPCreateExecutorProfile {
		if req.Name == "" || req.ExecutorID == "" {
			return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "executor_id and name are required", nil)
		}
		executor, err := h.taskSvc.GetExecutor(ctx, req.ExecutorID)
		if err != nil {
			return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeNotFound, "executor unavailable", nil)
		}
		target = workflowmodels.HoldObject{Kind: "executor", ID: executor.ID, Name: executor.Name}
		version = executor.UpdatedAt
	} else {
		profile, err := h.taskSvc.GetExecutorProfile(ctx, req.ProfileID)
		if err != nil {
			return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeNotFound, "executor profile unavailable", nil)
		}
		target = workflowmodels.HoldObject{Kind: "executor_profile", ID: profile.ID, Name: profile.Name}
		version = profile.UpdatedAt
	}
	objects := []workflowmodels.HoldObject{target}
	if req.Name != "" {
		objects = append(objects, workflowmodels.HoldObject{Kind: "profile_name", ID: req.Name, Name: req.Name})
	}
	objects = append(objects, executorChangeFields(msg.Payload)...)
	payload, err := json.Marshal(heldExecutorChange{Request: msg.Payload, Version: version})
	if err != nil {
		return nil, err
	}
	stored := *msg
	stored.Payload = payload
	return h.storeAssistantHold(ctx, &stored, principal, irreversibleActions[msg.Action], objects)
}

// Only field labels are public. Script bodies, credentials and environment
// values stay in the private request.
func executorChangeFields(payload json.RawMessage) []workflowmodels.HoldObject {
	var raw map[string]json.RawMessage
	if json.Unmarshal(payload, &raw) != nil {
		return nil
	}
	var fields []workflowmodels.HoldObject
	for _, key := range []string{"owner_user_id", "mcp_policy", "config", "prepare_script", "cleanup_script", "env_vars"} {
		if _, ok := raw[key]; ok {
			fields = append(fields, workflowmodels.HoldObject{Kind: "executor_field", ID: key})
		}
	}
	return fields
}

func restoreHeldCall(ctx context.Context, hold *workflowmodels.AssistantHold) (context.Context, json.RawMessage, error) {
	switch hold.Action {
	case ws.ActionMCPInvokePluginTool:
		return restorePluginCall(ctx, hold)
	case ws.ActionMCPCreateExecutorProfile, ws.ActionMCPUpdateExecutorProfile:
		var change heldExecutorChange
		if json.Unmarshal(hold.Payload, &change) != nil || len(change.Request) == 0 {
			return ctx, nil, errors.New("invalid executor confirmation")
		}
		return context.WithValue(ctx, confirmedExecutorVersionKey{}, change.Version), change.Request, nil
	default:
		return ctx, hold.Payload, nil
	}
}
