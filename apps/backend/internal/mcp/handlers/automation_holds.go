package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"sort"
	"strings"

	"github.com/kandev/kandev/internal/authz"
	"github.com/kandev/kandev/internal/automation"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	wf "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

const (
	automationKind = "automation"
	triggerKind    = "automation_trigger"
)

type automationReader interface {
	GetAutomation(context.Context, string) (*automation.Automation, error)
	GetTrigger(context.Context, string) (*automation.AutomationTrigger, error)
}

type heldAutomationEdit struct {
	Request  json.RawMessage
	Revision automation.ReviewedEdit
}

func isAutomationHold(hold *wf.AssistantHold) bool {
	return hold.Action == ws.ActionMCPLinkColumnAutomation || hold.Action == ws.ActionMCPCreateAutomation || (hold.Action == ws.ActionMCPUpdateSettings && len(hold.Affected) > 0 && (hold.Affected[0].Kind == automationKind || hold.Affected[0].Kind == triggerKind))
}

func restoreAutomationEdit(ctx context.Context, hold *wf.AssistantHold) (context.Context, json.RawMessage, error) {
	var call heldAutomationEdit
	if json.Unmarshal(hold.Payload, &call) != nil || len(call.Request) == 0 || call.Revision.WorkspaceID != hold.WorkspaceID || call.Revision.AutomationID == "" || call.Revision.ResourceRevision == 0 || hold.Affected[0].ID != call.Revision.AutomationID {
		return ctx, nil, errors.New("invalid automation confirmation")
	}
	return automation.WithReviewedEdit(ctx, call.Revision), call.Request, nil
}

func automationState(enabled bool) string {
	if enabled {
		return "enabled"
	}
	return "disabled"
}

func triggerLabel(kind automation.TriggerType) string {
	switch kind {
	case automation.TriggerTypeScheduled, automation.TriggerTypeGitHubPR, automation.TriggerTypeGitHubPRMerged, automation.TriggerTypeGitHubPush, automation.TriggerTypeGitHubCI, automation.TriggerTypeWebhook, automation.TriggerTypePluginEvent:
		return string(kind)
	default:
		return "trigger"
	}
}

func (h *Handlers) holdAutomationCreation(ctx context.Context, msg *ws.Message) (*ws.Message, error) {
	p, ok := mcpscope.PrincipalFromContext(ctx)
	if !ok || !holdsInteractiveSurface(p.Surface) {
		return nil, nil
	}
	var req automation.CreateAutomationRequest
	if msg.ParsePayload(&req) != nil || strings.TrimSpace(req.Name) == "" || h.automationCreator == nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "invalid automation request", nil)
	}
	if p.WorkspaceID == "" || req.WorkspaceID != p.WorkspaceID || h.taskSvc == nil || h.taskSvc.AuthorizeWorkspaceScope(ctx, p.WorkspaceID, authz.ScopeWorkspaceManage) != nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeForbidden, "automation creation is not authorized", nil)
	}
	if ctx.Value(holdConfirmedKey{}) != nil {
		return nil, nil
	}
	affected := []wf.HoldObject{{Kind: automationKind, ID: p.WorkspaceID, Name: req.Name}, {Kind: "automation_state", ID: automationState(req.Enabled == nil || *req.Enabled)}}
	for _, trigger := range req.Triggers {
		affected = append(affected, wf.HoldObject{Kind: "trigger_state", ID: automationState(trigger.Enabled), Name: triggerLabel(trigger.Type)})
	}
	policies, ok := creationPolicies(req)
	if !ok {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "invalid automation policies", nil)
	}
	return h.storeAssistantHold(ctx, msg, p, irreversibleActions[msg.Action], append(affected, policies...))
}

func creationPolicies(req automation.CreateAutomationRequest) ([]wf.HoldObject, bool) {
	var fields []wf.HoldObject
	for _, field := range []wf.HoldObject{
		{Kind: "automation_field", ID: "pr_merged_action", Name: string(req.PRMergedAction)},
		{Kind: "automation_field", ID: "pr_closed_action", Name: string(req.PRClosedAction)},
	} {
		if field.Name == "" {
			continue
		}
		if !validEndAction(automation.PREndAction(field.Name)) {
			return nil, false
		}
		fields = append(fields, field)
	}
	policy, err := automation.NormalizeRetryPolicy(req.RetryPolicy)
	if policy.Mode != automation.RetryModeDisabled {
		fields = append(fields, wf.HoldObject{Kind: "automation_field", ID: "retry_policy", Name: string(policy.Mode)})
	}
	return fields, err == nil
}

func (h *Handlers) automationSnapshot(ctx context.Context, workspace string, req settingsUpdateRequest) (automation.ReviewedEdit, []wf.HoldObject, error) {
	reader, ok := h.automationCreator.(automationReader)
	var rev automation.ReviewedEdit
	denied := errors.New("automation not available in this workspace")
	target := req.Target
	if !ok || workspace == "" || target.ResourceID == nil || (target.WorkspaceID != nil && *target.WorkspaceID != workspace) {
		return rev, nil, denied
	}
	rev.WorkspaceID = workspace
	rev.AutomationID = *target.ResourceID
	var objects []wf.HoldObject
	if target.ResourceType == triggerKind {
		tr, err := reader.GetTrigger(ctx, *target.ResourceID)
		if err != nil || tr == nil || tr.ID != *target.ResourceID {
			return rev, nil, denied
		}
		rev.AutomationID, rev.TriggerID, rev.TriggerRevision = tr.AutomationID, tr.ID, tr.TriggerRevision
		objects = append(objects, wf.HoldObject{Kind: "trigger", ID: tr.ID, Name: triggerLabel(tr.Type)})
	}
	a, err := reader.GetAutomation(ctx, rev.AutomationID)
	if err != nil || a == nil || a.ID != rev.AutomationID || a.WorkspaceID != workspace {
		return rev, nil, denied
	}
	rev.ResourceRevision = a.ResourceRevision
	return rev, append([]wf.HoldObject{{Kind: target.ResourceType, ID: a.ID, Name: a.Name}}, objects...), nil
}

func automationFieldValue(path string, value json.RawMessage) (string, bool) {
	if strings.TrimSpace(string(value)) == jsonNull {
		return "", false
	}
	switch path {
	case settingsEnabledField:
		var enabled bool
		if json.Unmarshal(value, &enabled) != nil {
			return "", false
		}
		return automationState(enabled), true
	case settingsNameField:
		var name string
		err := json.Unmarshal(value, &name)
		return name, err == nil && strings.TrimSpace(name) != ""
	case "pr_merged_action", "pr_closed_action":
		var action automation.PREndAction
		if json.Unmarshal(value, &action) != nil {
			return "", false
		}
		return string(action), validEndAction(action)
	case "retry_policy":
		var policy automation.RetryPolicy
		if json.Unmarshal(value, &policy) != nil {
			return "", false
		}
		normalized, err := automation.NormalizeRetryPolicy(policy)
		return string(normalized.Mode), err == nil
	default:
		return "", true
	}
}

func validEndAction(action automation.PREndAction) bool {
	return action == automation.PREndActionKeep || action == automation.PREndActionArchive || action == automation.PREndActionDelete
}

func (h *Handlers) automationPatch(req settingsUpdateRequest) ([]wf.HoldObject, bool) {
	fields := make([]wf.HoldObject, 0, len(req.Changes))
	seen := map[string]bool{}
	for key, value := range req.Changes {
		field, _, found := findTargetField(h.settingsRegistry, req.Target.ResourceType, key)
		if !found || seen[field.FieldPath] {
			return nil, false
		}
		seen[field.FieldPath] = true
		name, ok := automationFieldValue(field.FieldPath, value)
		if !ok {
			return nil, false
		}
		fields = append(fields, wf.HoldObject{Kind: "automation_field", ID: field.FieldPath, Name: name})
	}
	sort.Slice(fields, func(i, j int) bool { return fields[i].ID < fields[j].ID })
	return fields, len(fields) > 0
}

func (h *Handlers) holdAutomationSettings(ctx context.Context, msg *ws.Message, req settingsUpdateRequest) (*ws.Message, error) {
	p, ok := mcpscope.PrincipalFromContext(ctx)
	kind := req.Target.ResourceType
	if (kind != automationKind && kind != triggerKind) || !ok || !holdsInteractiveSurface(p.Surface) {
		return nil, nil
	}
	if err := h.settingsOperations.AuthorizeSettingsMutation(ctx, req.Target, req.Changes); err != nil {
		return settingsAuthorizationError(msg, err, "automation change is not authorized")
	}
	rev, objects, err := h.automationSnapshot(ctx, p.WorkspaceID, req)
	if err != nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeForbidden, err.Error(), nil)
	}
	if ctx.Value(holdConfirmedKey{}) != nil {
		if reviewed, found := automation.ReviewedEditFromContext(ctx); !found || reviewed != rev {
			return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "automation changed since preview", nil)
		}
		return nil, nil
	}
	fields, valid := h.automationPatch(req)
	if !valid {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "invalid automation changes", nil)
	}
	stored := *msg
	stored.Payload, err = json.Marshal(heldAutomationEdit{Request: msg.Payload, Revision: rev})
	if err != nil {
		return nil, err
	}
	return h.storeAssistantHold(ctx, &stored, p, "Update automation", append(objects, fields...))
}
