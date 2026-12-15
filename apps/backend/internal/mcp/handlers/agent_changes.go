package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"sort"
	"strings"

	agentctrl "github.com/kandev/kandev/internal/agent/settings/controller"
	"github.com/kandev/kandev/internal/agent/settings/store"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/settingscatalog"
	wfmodels "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

const agentResource = "agent"

type agentChange struct {
	support     *bool
	path        bool
	clearPath   bool
	approval    *bool
	profileName string
	fields      []string
}

func agentTarget(id string) settingscatalog.ResourceTarget {
	return settingscatalog.ResourceTarget{ResourceType: agentResource, ResourceID: &id}
}

func decodeAgentChange(fields map[string]json.RawMessage) (agentChange, error) {
	var edit agentChange
	for key, raw := range fields {
		switch strings.TrimPrefix(key, agentResource+".") {
		case "supports_mcp":
			if edit.support != nil || json.Unmarshal(raw, &edit.support) != nil || edit.support == nil {
				return edit, errors.New("invalid MCP support setting")
			}
		case "mcp_config_path":
			var path *string
			if edit.path || json.Unmarshal(raw, &path) != nil {
				return edit, errors.New("invalid MCP path setting")
			}
			edit.path = true
			edit.clearPath = path == nil || *path == ""
		default:
			return edit, errors.New("unsupported agent setting")
		}
	}
	if !edit.path && edit.support == nil {
		return edit, errors.New("empty agent edit")
	}
	return edit, nil
}

func (h *Handlers) prepareAgentUpdate(ctx context.Context, msg *ws.Message, request settingsUpdateRequest) (preparedMCPChange, error) {
	principal, ok := mcpscope.PrincipalFromContext(ctx)
	if !ok || !holdsInteractiveSurface(principal.Surface) {
		return preparedMCPChange{ctx: ctx, commit: func() {}}, nil
	}
	edit, err := decodeAgentChange(request.Changes)
	if err != nil || request.Target.ResourceID == nil {
		return rejectAgentEdit(msg, ws.ErrorCodeValidation, "Invalid agent settings")
	}
	return h.prepareAgentEdit(ctx, msg, principal, *request.Target.ResourceID, request, edit)
}

func (h *Handlers) prepareProfileCreation(ctx context.Context, msg *ws.Message, id, name string, fields map[string]json.RawMessage) (preparedMCPChange, error) {
	principal, ok := mcpscope.PrincipalFromContext(ctx)
	if !ok || !holdsInteractiveSurface(principal.Surface) {
		return preparedMCPChange{ctx: ctx}, nil
	}
	edit := agentChange{profileName: name}
	for key, value := range fields {
		if key == "auto_approve" {
			if err := json.Unmarshal(value, &edit.approval); err != nil {
				return rejectAgentEdit(msg, ws.ErrorCodeValidation, "Invalid auto-approval setting")
			}
			continue
		}
		edit.fields = append(edit.fields, key)
	}
	sort.Strings(edit.fields)
	// Creating a profile requires organization configuration authority, even with no optional settings.
	raw, _ := json.Marshal(name)
	request := settingsUpdateRequest{Target: settingscatalog.ResourceTarget{ResourceType: agentProfileResource}, Changes: map[string]json.RawMessage{"name": raw}}
	return h.prepareAgentEdit(ctx, msg, principal, id, request, edit)
}

func rejectAgentEdit(msg *ws.Message, code, reason string) (preparedMCPChange, error) {
	response, err := ws.NewError(msg.ID, msg.Action, code, reason, nil)
	return preparedMCPChange{response: response}, err
}

func (h *Handlers) prepareAgentEdit(ctx context.Context, msg *ws.Message, principal mcpscope.Principal, id string, request settingsUpdateRequest, edit agentChange) (preparedMCPChange, error) {
	if principal.WorkspaceID == "" || h.workflowSvc == nil || h.agentSettingsCtrl == nil || h.settingsOperations == nil || h.settingsOperations.AuthorizeSettingsMutation(ctx, request.Target, request.Changes) != nil {
		return rejectAgentEdit(msg, ws.ErrorCodeForbidden, "Agent changes require organization configuration permission")
	}
	agent, err := h.agentSettingsCtrl.AgentPreview(ctx, principal.WorkspaceID, id)
	if err != nil {
		return rejectAgentEdit(msg, ws.ErrorCodeNotFound, "Agent unavailable")
	}
	prepared := preparedMCPChange{ctx: store.WithAgentVersion(ctx, id, agent.UpdatedAt), commit: func() {}}
	if edit.path || edit.profileName != "" {
		if confirmed, approved := ctx.Value(confirmedProfileKey{}).(heldProfileCall); approved {
			if !confirmed.matches(agent.ID, agent.UpdatedAt) {
				return rejectAgentEdit(msg, ws.ErrorCodeValidation, "Agent changed before confirmation")
			}
			return prepared, nil
		}
		response, err := h.holdAgentEdit(ctx, msg, principal, agent, edit)
		return preparedMCPChange{response: response}, err
	}
	if edit.support != nil && agent.SupportsMCP != *edit.support {
		prepared.commit = func() { h.recordAgentSwitch(ctx, principal.WorkspaceID, agent, *edit.support) }
	}
	return prepared, nil
}

func (h *Handlers) holdAgentEdit(ctx context.Context, msg *ws.Message, principal mcpscope.Principal, agent agentctrl.AgentPreview, edit agentChange) (*ws.Message, error) {
	payload, err := json.Marshal(heldProfileCall{Request: msg.Payload, Version: agent.UpdatedAt, ProfileID: agent.ID})
	if err != nil {
		return nil, err
	}
	stored := *msg
	stored.Payload = payload
	affected := []wfmodels.HoldObject{{Kind: agentResource, ID: agent.ID, Name: agent.Name}}
	summary := "Set agent MCP configuration path"
	if edit.clearPath {
		summary = "Clear agent MCP configuration path"
		affected = append(affected, wfmodels.HoldObject{Kind: "clear_path", ID: "mcp_config_path"})
	}
	if edit.profileName != "" {
		summary = "Create agent profile"
		affected = append(affected, wfmodels.HoldObject{Kind: "new_profile", ID: edit.profileName, Name: edit.profileName})
		for _, field := range edit.fields {
			affected = append(affected, wfmodels.HoldObject{Kind: "profile_field", ID: field})
		}
	}
	if edit.approval != nil {
		state := heldSwitchState(*edit.approval)
		affected = append(affected, wfmodels.HoldObject{Kind: "profile_approval", ID: state})
	}
	if edit.support != nil {
		state := heldSwitchState(*edit.support)
		affected = append(affected, wfmodels.HoldObject{Kind: "mcp_enabled", ID: state})
	}
	return h.storeAssistantHold(ctx, &stored, principal, summary, affected)
}

type agentSwitch struct {
	Name    string `json:"agent_name"`
	Support bool   `json:"supports_mcp"`
}

func (h *Handlers) recordAgentSwitch(ctx context.Context, workspaceID string, agent agentctrl.AgentPreview, support bool) {
	h.workflowSvc.RecordResourceChange(ctx, wfmodels.ResourceChange{
		WorkspaceID: workspaceID, ContainerID: workspaceID, ResourceID: agent.ID, Kind: wfmodels.ChangeKindAgentMCP,
		Before: agentSwitch{agent.Name, agent.SupportsMCP}, After: agentSwitch{agent.Name, support},
	})
}

func (h *Handlers) undoAgentSwitch(ctx context.Context, c *wfmodels.WorkspaceChange) error {
	var before, after agentSwitch
	if json.Unmarshal(c.Before, &before) != nil || json.Unmarshal(c.After, &after) != nil || before.Support == after.Support {
		return wfmodels.ErrChangeNotFound
	}
	raw, _ := json.Marshal(before.Support)
	if h.settingsOperations == nil || h.settingsOperations.AuthorizeSettingsMutation(ctx, agentTarget(c.ResourceID), map[string]json.RawMessage{"supports_mcp": raw}) != nil {
		return wfmodels.ErrChangeNotFound
	}
	agent, err := h.agentSettingsCtrl.AgentPreview(ctx, c.WorkspaceID, c.ResourceID)
	if err != nil || agent.SupportsMCP != after.Support {
		return wfmodels.ErrChangeResourceChanged
	}
	_, err = h.agentSettingsCtrl.UpdateAgent(store.WithAgentVersion(ctx, agent.ID, agent.UpdatedAt), agentctrl.UpdateAgentRequest{ID: agent.ID, SupportsMCP: &before.Support})
	if errors.Is(err, store.ErrProfileChanged) {
		return wfmodels.ErrChangeResourceChanged
	}
	return err
}
