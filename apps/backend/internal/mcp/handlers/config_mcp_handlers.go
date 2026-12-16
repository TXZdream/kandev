package handlers

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"

	"github.com/kandev/kandev/internal/agent/mcpconfig"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/settingscatalog"
	ws "github.com/kandev/kandev/pkg/websocket"
	"go.uber.org/zap"
)

func (h *Handlers) handleGetMcpConfig(ctx context.Context, msg *ws.Message) (*ws.Message, error) {
	profileID, err := unmarshalStringField(msg.Payload, "profile_id")
	if err != nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeBadRequest, "Invalid payload: "+err.Error(), nil)
	}
	if profileID == "" {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "profile_id is required", nil)
	}

	config, err := h.mcpConfigSvc.GetConfigByProfileID(ctx, profileID)
	if err != nil {
		h.logger.Error("failed to get MCP config", zap.Error(err))
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeInternalError, "Failed to get MCP config", nil)
	}
	if !mcpscope.AgentSettingsVisible(ctx, config.WorkspaceID) {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeNotFound, "MCP configuration unavailable", nil)
	}
	return ws.NewResponse(msg.ID, msg.Action, assistantMCPConfig(config))
}

func (h *Handlers) handleUpdateMcpConfig(ctx context.Context, msg *ws.Message) (*ws.Message, error) {
	var req struct {
		ProfileID string          `json:"profile_id"`
		Enabled   *bool           `json:"enabled"`
		Servers   json.RawMessage `json:"servers"`
	}
	if err := json.Unmarshal(msg.Payload, &req); err != nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeBadRequest, "Invalid payload: "+err.Error(), nil)
	}
	if req.ProfileID == "" {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "profile_id is required", nil)
	}

	var fields map[string]json.RawMessage
	if err := msg.ParsePayload(&fields); err != nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeBadRequest, "invalid MCP request", nil)
	}
	delete(fields, "profile_id")
	var servers map[string]mcpconfig.ServerDef
	if req.Servers != nil {
		var decodeErr error
		servers, decodeErr = DecodeMCPServers(req.Servers)
		if decodeErr != nil {
			return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, decodeErr.Error(), nil)
		}
	}
	prepared, err := h.prepareMCPChange(ctx, msg, settingsUpdateRequest{Target: settingscatalog.ResourceTarget{ResourceType: mcpResource, ResourceID: &req.ProfileID}, Changes: fields})
	if err != nil || prepared.response != nil {
		return prepared.response, err
	}
	updated, err := h.mcpConfigSvc.PatchConfigByProfileID(prepared.ctx, req.ProfileID, mcpconfig.ConfigPatch{
		Enabled: req.Enabled,
		Servers: serverDefsPointer(servers),
	})
	if err != nil {
		h.logger.Error("failed to update MCP config", zap.Error(err))
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeInternalError, "Failed to update MCP config", nil)
	}
	prepared.commit()
	h.broadcastProfileMCPConfigUpdated(req.ProfileID, updated.WorkspaceID)
	return ws.NewResponse(msg.ID, msg.Action, assistantMCPConfig(updated))
}

func serverDefsPointer(value map[string]mcpconfig.ServerDef) *map[string]mcpconfig.ServerDef {
	if value == nil {
		return nil
	}
	return &value
}

func (h *Handlers) broadcastProfileMCPConfigUpdated(profileID, workspaceID string) {
	if h.settingsBroadcaster == nil || profileID == "" {
		return
	}
	var scopedWorkspaceID any
	if workspaceID != "" {
		scopedWorkspaceID = workspaceID
	}
	notification, err := ws.NewNotification(ws.ActionAgentProfileMCPConfigUpdated, map[string]any{
		"profile_id":   profileID,
		"workspace_id": scopedWorkspaceID,
	})
	if err != nil {
		return
	}
	if workspaceID != "" {
		workspaceHub, ok := h.settingsBroadcaster.(interface {
			BroadcastToWorkspaceOrDrop(string, *ws.Message)
		})
		if ok {
			workspaceHub.BroadcastToWorkspaceOrDrop(workspaceID, notification)
		}
		return
	}
	//ws:global profile MCP updates without workspace ownership are global.
	h.settingsBroadcaster.Broadcast(notification)
}

// DecodeMCPServers accepts complete definitions only. A caller cannot replay
// the redacted inventory as a replacement for executable server settings.
func DecodeMCPServers(raw json.RawMessage) (map[string]mcpconfig.ServerDef, error) {
	var servers map[string]mcpconfig.ServerDef
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.DisallowUnknownFields()
	if decoder.Decode(&servers) != nil || servers == nil {
		return nil, errors.New("provide complete MCP server definitions, not a redacted inventory")
	}
	return servers, nil
}

// MCPServerSummary is the public view shared by the catalog and MCP tools.
type MCPServerSummary struct {
	Type     mcpconfig.ServerType `json:"type,omitempty"`
	Mode     mcpconfig.ServerMode `json:"mode,omitempty"`
	Redacted bool                 `json:"redacted"`
}

func assistantMCPConfig(config *mcpconfig.ProfileConfig) map[string]any {
	servers := make(map[string]MCPServerSummary, len(config.Servers))
	for name, server := range config.Servers {
		servers[name] = MCPServerSummary{Type: server.Type, Mode: server.Mode, Redacted: true}
	}
	return map[string]any{"profile_id": config.ProfileID, "profile_name": config.ProfileName, "agent_id": config.AgentID, "agent_name": config.AgentName, "enabled": config.Enabled, "servers": servers}
}
