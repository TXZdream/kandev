package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/task/contract"
	workflowmodels "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

const executorProfileKind = "executor_profile"

type heldSettingsChange struct {
	Review  *[32]byte `json:"review,omitempty"`
	Request json.RawMessage
	Version time.Time
}

type confirmedSettingsVersionKey struct{}

func (h *Handlers) holdExecutorChange(ctx context.Context, msg *ws.Message, principal mcpscope.Principal) (*ws.Message, error) {
	var fields map[string]json.RawMessage
	if msg.ParsePayload(&fields) != nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "invalid executor request", nil)
	}
	create := msg.Action == ws.ActionMCPCreateExecutorProfile
	idField := "profile_id"
	if create {
		idField = "executor_id"
	}
	id, _ := unmarshalStringField(msg.Payload, idField)
	return h.previewExecutorChange(ctx, msg, principal, executorPreview{executor: create, id: id, fields: fields, summary: irreversibleActions[msg.Action]})
}

type executorPreview struct {
	executor bool
	id       string
	fields   map[string]json.RawMessage
	summary  string
}

func (h *Handlers) holdExecutorSettings(ctx context.Context, msg *ws.Message, req settingsUpdateRequest) (*ws.Message, error) {
	kind := req.Target.ResourceType
	if (kind != "executor" && kind != executorProfileKind) || ctx.Value(holdConfirmedKey{}) != nil {
		return nil, nil
	}
	principal, ok := mcpscope.PrincipalFromContext(ctx)
	if !ok || !holdsInteractiveSurface(principal.Surface) {
		return nil, nil
	}
	if err := h.settingsOperations.AuthorizeSettingsMutation(ctx, req.Target, req.Changes); err != nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeForbidden, "executor settings change is not authorized", nil)
	}
	if req.Target.ResourceID == nil || h.taskSvc == nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "executor target unavailable", nil)
	}
	fields := make(map[string]json.RawMessage, len(req.Changes))
	for key, value := range req.Changes {
		field, _, found := findTargetField(h.settingsRegistry, kind, key)
		if _, duplicate := fields[field.FieldPath]; !found || duplicate {
			return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "invalid executor setting", nil)
		}
		fields[field.FieldPath] = value
	}
	summary := "Update executor"
	if kind == executorProfileKind {
		summary = irreversibleActions[ws.ActionMCPUpdateExecutorProfile]
	}
	return h.previewExecutorChange(ctx, msg, principal, executorPreview{executor: kind == "executor", id: *req.Target.ResourceID, fields: fields, summary: summary})
}

// ConfirmedSettingsVersion is available only during server-side replay of
// the stored request. The settings adapter uses it for a conditional write.
func ConfirmedSettingsVersion(ctx context.Context) *time.Time {
	version, ok := ctx.Value(confirmedSettingsVersionKey{}).(time.Time)
	if !ok {
		return nil
	}
	return &version
}

func (h *Handlers) previewExecutorChange(ctx context.Context, msg *ws.Message, principal mcpscope.Principal, req executorPreview) (*ws.Message, error) {
	var name string
	if raw, ok := req.fields["name"]; ok {
		if json.Unmarshal(raw, &name) != nil || name == "" {
			return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "invalid name", nil)
		}
	}
	if msg.Action == ws.ActionMCPCreateExecutorProfile && name == "" {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "name is required", nil)
	}
	if raw, ok := req.fields["config"]; ok && (!req.executor || msg.Action == ws.ActionMCPCreateExecutorProfile) {
		var config map[string]string
		if json.Unmarshal(raw, &config) != nil || rejectOperatorConfigKeys(config) != nil {
			return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "invalid executor profile configuration", nil)
		}
	}
	target, version, err := h.executorTarget(ctx, req)
	if err != nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeNotFound, "executor target unavailable", nil)
	}
	objects := []workflowmodels.HoldObject{target}
	if name != "" {
		objects = append(objects, workflowmodels.HoldObject{Kind: "profile_name", ID: name, Name: name})
	}
	objects = append(objects, executorChangeFields(req.fields)...)
	payload, err := json.Marshal(heldSettingsChange{Request: msg.Payload, Version: version})
	if err != nil {
		return nil, err
	}
	stored := *msg
	stored.Payload = payload
	return h.storeAssistantHold(ctx, &stored, principal, req.summary, objects)
}

func (h *Handlers) executorTarget(ctx context.Context, req executorPreview) (workflowmodels.HoldObject, time.Time, error) {
	if req.executor {
		ex, err := h.taskSvc.GetExecutor(ctx, req.id)
		if err != nil {
			return workflowmodels.HoldObject{}, time.Time{}, err
		}
		return workflowmodels.HoldObject{Kind: "executor", ID: ex.ID, Name: ex.Name}, ex.UpdatedAt, nil
	}
	profile, err := h.taskSvc.GetExecutorProfile(ctx, req.id)
	if err != nil {
		return workflowmodels.HoldObject{}, time.Time{}, err
	}
	return workflowmodels.HoldObject{Kind: executorProfileKind, ID: profile.ID, Name: profile.Name}, profile.UpdatedAt, nil
}

// Preview the access level without disclosing user IDs or configuration values.
func executorChangeFields(raw map[string]json.RawMessage) []workflowmodels.HoldObject {
	var fields []workflowmodels.HoldObject
	for _, key := range []string{"type", "status", "resumable", "owner_user_id", "mcp_policy", "config", "prepare_script", "cleanup_script", "env_vars"} {
		value, ok := raw[key]
		if !ok {
			continue
		}
		field := workflowmodels.HoldObject{Kind: "executor_field", ID: key}
		if key == "owner_user_id" {
			var owner string
			if json.Unmarshal(value, &owner) == nil {
				field.Name = "shared"
				if owner != "" {
					field.Name = "private"
				}
			}
		}
		fields = append(fields, field)
	}
	return fields
}

func restoreHeldCall(ctx context.Context, hold *workflowmodels.AssistantHold) (context.Context, json.RawMessage, error) {
	if isWatchHold(hold) {
		return restoreWatch(ctx, hold)
	}
	if isReviewAutomation(hold.Action) {
		return restoreReviewAutomation(ctx, hold)
	}
	if hold.Action == ws.ActionMCPUpdateSettings && isAutomationHold(hold) {
		return restoreAutomationEdit(ctx, hold)
	}
	if isPromptHold(hold) {
		return restorePromptCall(ctx, hold)
	}
	if taskArtifactDeletion(hold.Action) {
		return restoreTaskArtifactDelete(ctx, hold)
	}
	if isProfileHold(hold) {
		return restoreProfileCall(ctx, hold)
	}
	switch hold.Action {
	case ws.ActionMCPCreateCanvas, ws.ActionMCPPublishCanvas:
		return restoreCanvasCall(ctx, hold)
	case ws.ActionMCPInvokePluginTool:
		return restorePluginCall(ctx, hold)
	case ws.ActionMCPCreateExecutorProfile, ws.ActionMCPUpdateExecutorProfile, ws.ActionMCPUpdateSettings:
		return restoreSettingsCall(ctx, hold)
	default:
		return ctx, hold.Payload, nil
	}
}

func restoreSettingsCall(ctx context.Context, hold *workflowmodels.AssistantHold) (context.Context, json.RawMessage, error) {
	var change heldSettingsChange
	if json.Unmarshal(hold.Payload, &change) != nil || len(change.Request) == 0 {
		return ctx, nil, errors.New("invalid settings confirmation")
	}
	if isRepositorySettingsHold(hold) && executionSetting(hold.Affected[0].Kind) {
		target := hold.Affected[0]
		ctx = contract.WithReviewedSetting(ctx, contract.ReviewedSetting{Kind: target.Kind, ID: target.ID, Version: change.Version})
	}
	return context.WithValue(ctx, confirmedSettingsVersionKey{}, change.Version), change.Request, nil
}
