package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"sort"
	"strings"

	"github.com/kandev/kandev/internal/agent/mcpconfig"
	"github.com/kandev/kandev/internal/agent/settings/store"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/settingscatalog"
	"github.com/kandev/kandev/internal/settingscatalog/review"
	wfmodels "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

const mcpResource = "agent_profile_mcp"

type mcpChange struct {
	enabled *bool
	servers map[string]mcpconfig.ServerDef
}

type mcpToggleSnapshot struct {
	ProfileName string `json:"profile_name"`
	Enabled     bool   `json:"enabled"`
}

func decodeMCPChange(fields map[string]json.RawMessage) (mcpChange, error) {
	var patch mcpChange
	for key, value := range fields {
		switch strings.TrimPrefix(key, mcpResource+".") {
		case settingsEnabledField:
			if patch.enabled != nil || json.Unmarshal(value, &patch.enabled) != nil || patch.enabled == nil {
				return patch, errors.New("invalid MCP enabled setting")
			}
		case "servers":
			if patch.servers != nil {
				return patch, errors.New("duplicate MCP servers")
			}
			servers, err := DecodeMCPServers(value)
			if err != nil {
				return patch, err
			}
			patch.servers = servers
		default:
			return patch, errors.New("unknown MCP setting")
		}
	}
	if patch.enabled == nil && patch.servers == nil {
		return patch, errors.New("empty MCP update")
	}
	return patch, nil
}

type preparedMCPChange struct {
	ctx      context.Context
	commit   func()
	response *ws.Message
}

func (h *Handlers) canChangeMCP(ctx context.Context, request settingsUpdateRequest, workspaceID string) bool {
	return request.Target.ResourceID != nil && workspaceID != "" && h.workflowSvc != nil && h.mcpConfigSvc != nil &&
		h.settingsOperations != nil && h.settingsOperations.AuthorizeSettingsMutation(ctx, request.Target, request.Changes) == nil
}

func (h *Handlers) prepareSettingsChange(ctx context.Context, msg *ws.Message, request settingsUpdateRequest) (preparedMCPChange, error) {
	if review.Managed(request.Target.ResourceType) {
		return h.prepareManagedEdit(ctx, msg, request)
	}
	if request.Target.ResourceType == githubSettingsKind {
		prepared := preparedMCPChange{ctx: ctx, commit: func() {}}
		response, err := h.holdGitHubSettings(ctx, msg, request)
		prepared.response = response
		return prepared, err
	}
	if watchResource(request.Target.ResourceType) {
		return h.prepareWatchEdit(ctx, msg, request)
	}
	if request.Target.ResourceType == agentResource {
		return h.prepareAgentUpdate(ctx, msg, request)
	}
	return h.prepareMCPChange(ctx, msg, request)
}

func heldSwitchState(enabled bool) string {
	if enabled {
		return "on"
	}
	return "off"
}

func (h *Handlers) prepareMCPChange(ctx context.Context, msg *ws.Message, request settingsUpdateRequest) (preparedMCPChange, error) {
	prepared := preparedMCPChange{ctx: ctx, commit: func() {}}
	principal, ok := mcpscope.PrincipalFromContext(ctx)
	if request.Target.ResourceType != mcpResource || !ok || !holdsInteractiveSurface(principal.Surface) {
		return prepared, nil
	}
	deny := func(code, reason string) (preparedMCPChange, error) {
		resp, err := ws.NewError(msg.ID, msg.Action, code, reason, nil)
		return preparedMCPChange{response: resp}, err
	}
	if !h.canChangeMCP(ctx, request, principal.WorkspaceID) {
		return deny(ws.ErrorCodeForbidden, "MCP configuration change is not authorized")
	}
	patch, err := decodeMCPChange(request.Changes)
	if err != nil {
		return deny(ws.ErrorCodeValidation, err.Error())
	}
	config, err := h.mcpConfigSvc.GetConfigByProfileID(ctx, *request.Target.ResourceID)
	if err != nil || (config.WorkspaceID != "" && config.WorkspaceID != principal.WorkspaceID) {
		return deny(ws.ErrorCodeNotFound, "MCP configuration unavailable")
	}
	confirmed, approved := ctx.Value(confirmedProfileKey{}).(heldProfileCall)
	if approved && !confirmed.matches(config.ProfileID, config.UpdatedAt) {
		return deny(ws.ErrorCodeValidation, "MCP configuration changed before confirmation")
	}
	if patch.servers != nil && !approved {
		response, holdErr := h.holdMCPServers(ctx, msg, principal, config, patch)
		return preparedMCPChange{response: response}, holdErr
	}
	if patch.servers == nil && *patch.enabled != config.Enabled {
		prepared.commit = func() { h.recordMCPToggle(ctx, principal.WorkspaceID, config, *patch.enabled) }
	}
	prepared.ctx = store.WithMCPConfigVersion(ctx, config.UpdatedAt)
	return prepared, nil
}

func (h *Handlers) holdMCPServers(ctx context.Context, msg *ws.Message, principal mcpscope.Principal, config *mcpconfig.ProfileConfig, patch mcpChange) (*ws.Message, error) {
	payload, err := json.Marshal(heldProfileCall{Request: msg.Payload, Version: config.UpdatedAt, ProfileID: config.ProfileID})
	if err != nil {
		return nil, err
	}
	stored := *msg
	stored.Payload = payload
	objects := []wfmodels.HoldObject{{Kind: mcpResource, ID: config.ProfileID, Name: config.ProfileName}}
	servers := []wfmodels.HoldObject{}
	for name := range config.Servers {
		if _, kept := patch.servers[name]; !kept {
			servers = append(servers, wfmodels.HoldObject{Kind: "mcp_remove", ID: name})
		}
	}
	for name := range patch.servers {
		servers = append(servers, wfmodels.HoldObject{Kind: "mcp_set", ID: name})
	}
	sort.Slice(servers, func(i, j int) bool { return servers[i].ID < servers[j].ID })
	if patch.enabled != nil {
		state := heldSwitchState(*patch.enabled)
		objects = append(objects, wfmodels.HoldObject{Kind: "mcp_enabled", ID: state})
	}
	return h.storeAssistantHold(ctx, &stored, principal, "Replace MCP servers", append(objects, servers...))
}

func (h *Handlers) recordMCPToggle(ctx context.Context, workspaceID string, config *mcpconfig.ProfileConfig, enabled bool) {
	h.workflowSvc.RecordResourceChange(ctx, wfmodels.ResourceChange{
		WorkspaceID: workspaceID, ContainerID: workspaceID, ResourceID: config.ProfileID, Kind: wfmodels.ChangeKindMCPEnabled,
		Before: mcpToggleSnapshot{ProfileName: config.ProfileName, Enabled: config.Enabled},
		After:  mcpToggleSnapshot{ProfileName: config.ProfileName, Enabled: enabled},
	})
}

func (h *Handlers) undoMCPEnabled(ctx context.Context, change *wfmodels.WorkspaceChange) error {
	var before, after mcpToggleSnapshot
	if json.Unmarshal(change.Before, &before) != nil || json.Unmarshal(change.After, &after) != nil || before.Enabled == after.Enabled {
		return wfmodels.ErrChangeNotFound
	}
	target := settingscatalog.ResourceTarget{ResourceType: mcpResource, ResourceID: &change.ResourceID}
	value, _ := json.Marshal(before.Enabled)
	if h.settingsOperations == nil || h.settingsOperations.AuthorizeSettingsMutation(ctx, target, map[string]json.RawMessage{"enabled": value}) != nil {
		return wfmodels.ErrChangeNotFound
	}
	current, err := h.mcpConfigSvc.GetConfigByProfileID(ctx, change.ResourceID)
	if err != nil {
		return err
	}
	if current.WorkspaceID != "" && current.WorkspaceID != change.WorkspaceID {
		return wfmodels.ErrChangeNotFound
	}
	if current.Enabled != after.Enabled {
		return wfmodels.ErrChangeResourceChanged
	}
	updated, err := h.mcpConfigSvc.PatchConfigByProfileID(store.WithMCPConfigVersion(ctx, current.UpdatedAt), change.ResourceID, mcpconfig.ConfigPatch{Enabled: &before.Enabled})
	if errors.Is(err, store.ErrProfileChanged) {
		return wfmodels.ErrChangeResourceChanged
	}
	if err != nil {
		return err
	}
	h.broadcastProfileMCPConfigUpdated(change.ResourceID, updated.WorkspaceID)
	return nil
}
