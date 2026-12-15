package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"sort"
	"time"

	agentctrl "github.com/kandev/kandev/internal/agent/settings/controller"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	wfmodels "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

type heldProfileCall struct {
	Request   json.RawMessage
	Version   time.Time
	ProfileID string
}

func (call heldProfileCall) matches(id string, version time.Time) bool {
	return call.ProfileID == id && call.Version.Equal(version)
}

type confirmedProfileKey struct{}

func isProfileHold(hold *wfmodels.AssistantHold) bool {
	switch hold.Action {
	case ws.ActionMCPUpdateAgentProfile, ws.ActionMCPUpdateMcpConfig, ws.ActionMCPUpdateAgent, ws.ActionMCPCreateAgentProfile:
		return true
	}
	if hold.Action != ws.ActionMCPUpdateSettings || len(hold.Affected) == 0 {
		return false
	}
	kind := hold.Affected[0].Kind
	return kind == agentProfileResource || kind == mcpResource || kind == agentResource
}

func restoreProfileCall(ctx context.Context, hold *wfmodels.AssistantHold) (context.Context, json.RawMessage, error) {
	var call heldProfileCall
	if json.Unmarshal(hold.Payload, &call) != nil || len(call.Request) == 0 || len(hold.Affected) == 0 || call.ProfileID != hold.Affected[0].ID {
		return ctx, nil, errors.New("invalid profile confirmation")
	}
	return context.WithValue(ctx, confirmedProfileKey{}, call), call.Request, nil
}

func forcedProfileDisable(req settingsUpdateRequest) bool {
	raw := req.Changes["enabled"]
	if raw == nil {
		raw = req.Changes["agent_profile.enabled"]
	}
	var force, enabled bool
	return json.Unmarshal(req.Options["force"], &force) == nil && force && json.Unmarshal(raw, &enabled) == nil && !enabled
}

func (h *Handlers) profileFields(req settingsUpdateRequest) ([]string, bool, error) {
	fields := make([]string, 0, len(req.Changes))
	needsHold := forcedProfileDisable(req)
	if needsHold {
		fields = append(fields, "force")
	}
	for key, value := range req.Changes {
		field, _, ok := findTargetField(h.settingsRegistry, agentProfileResource, key)
		if !ok || !field.Writable {
			return nil, false, errors.New("unsupported profile setting")
		}
		if err := validateJSONType(value, field.JSONType, field.Nullable); err != nil {
			return nil, false, err
		}
		fields = append(fields, field.FieldPath)
		needsHold = needsHold || !agentctrl.ProfileReceiptField(field.FieldPath)
	}
	sort.Strings(fields)
	for i := 1; i < len(fields); i++ {
		if fields[i] == fields[i-1] {
			return nil, false, errors.New("duplicate profile setting")
		}
	}
	return fields, needsHold, nil
}

func (h *Handlers) holdProfileSettings(ctx context.Context, msg *ws.Message, req settingsUpdateRequest) (*ws.Message, error) {
	principal, ok := mcpscope.PrincipalFromContext(ctx)
	if req.Target.ResourceType != agentProfileResource || !ok || !holdsInteractiveSurface(principal.Surface) {
		return nil, nil
	}
	if !h.canEditProfile(ctx, req, principal.WorkspaceID) {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeForbidden, "Agent profile changes require organization configuration permission", nil)
	}
	fields, hold, err := h.profileFields(req)
	if err != nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, err.Error(), nil)
	}
	if !hold {
		return nil, nil
	}
	id := *req.Target.ResourceID
	name, version, err := h.agentSettingsCtrl.ProfilePreview(ctx, principal.WorkspaceID, id)
	if err != nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeNotFound, "Agent profile unavailable", nil)
	}
	if confirmed, approved := ctx.Value(confirmedProfileKey{}).(heldProfileCall); approved {
		if !confirmed.matches(id, version) {
			return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "Agent profile changed before confirmation", nil)
		}
		return nil, nil
	}
	stored := *msg
	stored.Payload, err = json.Marshal(heldProfileCall{Request: msg.Payload, ProfileID: id, Version: version})
	if err != nil {
		return nil, err
	}
	affected := []wfmodels.HoldObject{{Kind: agentProfileResource, ID: id, Name: name}}
	for _, field := range fields {
		affected = append(affected, wfmodels.HoldObject{Kind: "profile_field", ID: field})
	}
	return h.storeAssistantHold(ctx, &stored, principal, "Update agent profile", affected)
}

func (h *Handlers) canEditProfile(ctx context.Context, req settingsUpdateRequest, workspaceID string) bool {
	return req.Target.ResourceID != nil && workspaceID != "" && h.workflowSvc != nil && h.agentSettingsCtrl != nil && h.settingsRegistry != nil && h.settingsOperations != nil &&
		h.settingsOperations.AuthorizeSettingsMutation(ctx, req.Target, req.Changes) == nil
}
