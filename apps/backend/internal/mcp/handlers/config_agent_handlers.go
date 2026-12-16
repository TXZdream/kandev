package handlers

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"slices"
	"strings"

	agentsettingscontroller "github.com/kandev/kandev/internal/agent/settings/controller"
	agentsettingsdto "github.com/kandev/kandev/internal/agent/settings/dto"
	"github.com/kandev/kandev/internal/events"
	"github.com/kandev/kandev/internal/events/bus"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	ws "github.com/kandev/kandev/pkg/websocket"
	"go.uber.org/zap"
)

const assistantRedactedValue = "[redacted]"

func assistantProfile(profile agentsettingsdto.AgentProfileDTO) agentsettingsdto.AgentProfileDTO {
	if profile.ProviderAPIKeySecretID != "" {
		profile.ProviderAPIKeySecretID = assistantRedactedValue
	}
	profile.EnvVars = slices.Clone(profile.EnvVars)
	for i := range profile.EnvVars {
		if profile.EnvVars[i].Value != "" {
			profile.EnvVars[i].Value = assistantRedactedValue
		}
	}
	return profile
}

func redactAgentProfiles(agent *agentsettingsdto.AgentDTO) {
	for i, profile := range agent.Profiles {
		agent.Profiles[i] = assistantProfile(profile)
	}
}

func (h *Handlers) handleListAgents(ctx context.Context, msg *ws.Message) (*ws.Message, error) {
	resp, err := h.agentSettingsCtrl.ListAgents(ctx)
	if err != nil {
		h.logger.Error("failed to list agents", zap.Error(err))
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeInternalError, "Failed to list agents", nil)
	}
	resp.Agents = slices.DeleteFunc(resp.Agents, func(a agentsettingsdto.AgentDTO) bool {
		return a.WorkspaceID != nil && !mcpscope.AgentSettingsVisible(ctx, *a.WorkspaceID)
	})
	resp.Total = len(resp.Agents)
	for i := range resp.Agents {
		redactAgentProfiles(&resp.Agents[i])
	}
	return ws.NewResponse(msg.ID, msg.Action, resp)
}

func (h *Handlers) handleUpdateAgent(ctx context.Context, msg *ws.Message) (*ws.Message, error) {
	var req struct {
		AgentID       string  `json:"agent_id"`
		SupportsMCP   *bool   `json:"supports_mcp"`
		MCPConfigPath *string `json:"mcp_config_path"`
	}
	if err := json.Unmarshal(msg.Payload, &req); err != nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeBadRequest, "Invalid payload: "+err.Error(), nil)
	}
	if req.AgentID == "" {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "agent_id is required", nil)
	}

	var fields map[string]json.RawMessage
	if err := msg.ParsePayload(&fields); err != nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeBadRequest, "Invalid agent payload", nil)
	}
	delete(fields, "agent_id")
	_, pathSet := fields["mcp_config_path"]
	prepared, err := h.prepareAgentUpdate(ctx, msg, settingsUpdateRequest{Target: agentTarget(req.AgentID), Changes: fields})
	if err != nil || prepared.response != nil {
		return prepared.response, err
	}
	agent, err := h.agentSettingsCtrl.UpdateAgent(prepared.ctx, agentsettingscontroller.UpdateAgentRequest{
		ID:            req.AgentID,
		SupportsMCP:   req.SupportsMCP,
		MCPConfigPath: req.MCPConfigPath, MCPConfigPathSet: pathSet,
	})
	if err != nil {
		h.logger.Error("failed to update agent", zap.Error(err))
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeInternalError, "Failed to update agent", nil)
	}
	prepared.commit()
	redactAgentProfiles(agent)
	return ws.NewResponse(msg.ID, msg.Action, agent)
}

func (h *Handlers) handleListAgentProfiles(ctx context.Context, msg *ws.Message) (*ws.Message, error) {
	agentID, err := unmarshalStringField(msg.Payload, "agent_id")
	if err != nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeBadRequest, "Invalid payload: "+err.Error(), nil)
	}
	if agentID == "" {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "agent_id is required", nil)
	}

	agent, err := h.agentSettingsCtrl.GetAgent(ctx, agentID)
	if err != nil {
		h.logger.Error("failed to get agent profiles", zap.Error(err))
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeInternalError, "Failed to get agent profiles", nil)
	}
	if agent.WorkspaceID != nil && !mcpscope.AgentSettingsVisible(ctx, *agent.WorkspaceID) {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeNotFound, "Agent unavailable", nil)
	}
	redactAgentProfiles(agent)
	return ws.NewResponse(msg.ID, msg.Action, map[string]interface{}{
		"profiles": agent.Profiles,
		"total":    len(agent.Profiles),
	})
}

func (h *Handlers) handleCreateAgentProfile(ctx context.Context, msg *ws.Message) (*ws.Message, error) {
	var envelope struct {
		AgentID     string                     `json:"agent_id"`
		Name        string                     `json:"name"`
		Model       *string                    `json:"model"`
		AutoApprove *bool                      `json:"auto_approve"`
		Settings    map[string]json.RawMessage `json:"settings"`
	}
	if err := json.Unmarshal(msg.Payload, &envelope); err != nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeBadRequest, "Invalid payload: "+err.Error(), nil)
	}
	if envelope.AgentID == "" {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "agent_id is required", nil)
	}
	if envelope.Name == "" {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "name is required", nil)
	}
	for key := range envelope.Settings {
		if key == "agent_id" || key == "name" {
			return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "settings cannot override agent_id or name", map[string]interface{}{"field": key})
		}
	}
	settings := make(map[string]json.RawMessage, len(envelope.Settings)+3)
	for key, value := range envelope.Settings {
		settings[key] = value
	}
	if envelope.Model != nil {
		if _, exists := settings["model"]; exists {
			return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "model was supplied both at the top level and in settings", nil)
		}
		encoded, _ := json.Marshal(*envelope.Model)
		settings["model"] = encoded
	}
	if envelope.AutoApprove != nil {
		if _, exists := settings["auto_approve"]; exists {
			return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "auto_approve was supplied both at the top level and in settings", nil)
		}
		encoded, _ := json.Marshal(*envelope.AutoApprove)
		settings["auto_approve"] = encoded
	}
	encoded, err := json.Marshal(settings)
	if err != nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeBadRequest, "Invalid settings payload", nil)
	}
	var req agentsettingsdto.ProfileCreateRequest
	decoder := json.NewDecoder(bytes.NewReader(encoded))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&req); err != nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeBadRequest, "Invalid settings payload: "+err.Error(), nil)
	}
	var trailing any
	if err := decoder.Decode(&trailing); err != io.EOF {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeBadRequest, "Invalid settings payload", nil)
	}
	req.AgentID = envelope.AgentID
	req.Name = envelope.Name
	if err := req.Validate(); err != nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, err.Error(), nil)
	}

	prepared, err := h.prepareProfileCreation(ctx, msg, req.AgentID, req.Name, settings)
	if err != nil || prepared.response != nil {
		return prepared.response, err
	}
	profile, err := h.agentSettingsCtrl.CreateProfile(prepared.ctx, agentsettingscontroller.CreateProfileRequestFromDTO(req))
	if err != nil {
		h.logger.Error("failed to create agent profile", zap.Error(err))
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeInternalError, "Failed to create agent profile: "+err.Error(), nil)
	}
	h.publishAgentProfileEvent(ctx, events.AgentProfileCreated, profile)
	return ws.NewResponse(msg.ID, msg.Action, assistantProfile(*profile))
}

func (h *Handlers) handleDeleteAgentProfile(ctx context.Context, msg *ws.Message) (*ws.Message, error) {
	profileID, err := unmarshalStringField(msg.Payload, "profile_id")
	if err != nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeBadRequest, "Invalid payload: "+err.Error(), nil)
	}
	if profileID == "" {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "profile_id is required", nil)
	}

	profile, err := h.agentSettingsCtrl.DeleteProfile(ctx, profileID, false)
	if err != nil {
		var inUseErr *agentsettingscontroller.ErrProfileInUseDetail
		if errors.As(err, &inUseErr) {
			return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "Cannot delete: profile is used by an active agent session", nil)
		}
		if errors.Is(err, agentsettingscontroller.ErrAgentProfileNotFound) {
			return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeNotFound, "Agent profile not found", nil)
		}
		// Only an unclassified failure is a server error. Deleting a profile
		// that is gone, or one still in use, are client conditions, and the
		// REST sibling likewise logs only in its 500 branch.
		h.logger.Error("failed to delete agent profile", zap.Error(err))
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeInternalError, "Failed to delete agent profile: "+err.Error(), nil)
	}
	h.publishAgentProfileEvent(ctx, events.AgentProfileDeleted, profile)
	return ws.NewResponse(msg.ID, msg.Action, assistantProfile(*profile))
}

// Resolve catalog keys before decoding the DTO so approval and execution
// address the same fields, including aliases across both input locations.
func (h *Handlers) profilePatch(top, nested map[string]json.RawMessage) (map[string]json.RawMessage, error) {
	delete(top, "profile_id")
	delete(top, "settings")
	patch := make(map[string]json.RawMessage, len(top)+len(nested))
	for _, source := range []map[string]json.RawMessage{top, nested} {
		for key, value := range source {
			if strings.HasPrefix(key, agentProfileResource+".") {
				if h.settingsRegistry == nil {
					return nil, errors.New("profile settings catalog unavailable")
				}
				field, _, ok := findTargetField(h.settingsRegistry, agentProfileResource, key)
				if !ok || !field.Writable {
					return nil, errors.New("unsupported profile setting")
				}
				key = field.FieldPath
			}
			if _, exists := patch[key]; exists {
				return nil, errors.New("duplicate profile setting")
			}
			patch[key] = value
		}
	}
	return patch, nil
}

func (h *Handlers) handleUpdateAgentProfile(ctx context.Context, msg *ws.Message) (*ws.Message, error) {
	var envelope struct {
		ProfileID string                     `json:"profile_id"`
		Settings  map[string]json.RawMessage `json:"settings"`
	}
	var raw map[string]json.RawMessage
	if err := json.Unmarshal(msg.Payload, &raw); err != nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeBadRequest, "Invalid payload: "+err.Error(), nil)
	}
	if err := json.Unmarshal(msg.Payload, &envelope); err != nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeBadRequest, "Invalid payload: "+err.Error(), nil)
	}
	if envelope.ProfileID == "" {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "profile_id is required", nil)
	}
	settings, err := h.profilePatch(raw, envelope.Settings)
	if err != nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, err.Error(), nil)
	}
	encodedID, _ := json.Marshal(envelope.ProfileID)
	settings["id"] = encodedID
	encoded, err := json.Marshal(settings)
	if err != nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeBadRequest, "Invalid profile settings", nil)
	}
	var req agentsettingsdto.ProfileUpdateRequest
	if err := json.Unmarshal(encoded, &req); err != nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeBadRequest, "Invalid profile settings: "+err.Error(), nil)
	}
	if err := req.Validate(); err != nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, err.Error(), nil)
	}
	return h.applyAgentProfileUpdate(ctx, msg, req, settings)
}

func (h *Handlers) applyAgentProfileUpdate(ctx context.Context, msg *ws.Message, req agentsettingsdto.ProfileUpdateRequest, settings map[string]json.RawMessage) (*ws.Message, error) {
	delete(settings, "id")
	request := settingsUpdateRequest{Target: profileTarget(req.ID), Changes: settings}
	if force, ok := settings["force"]; ok {
		request.Options = map[string]json.RawMessage{"force": force}
		delete(settings, "force")
	}
	if held, err := h.holdProfileSettings(ctx, msg, request); held != nil || err != nil {
		return held, err
	}
	ctx, commitReceipt := h.observeProfileEdit(ctx, request.Target)
	profile, err := h.agentSettingsCtrl.UpdateProfile(ctx, agentsettingscontroller.UpdateProfileRequestFromDTO(req))
	if err != nil {
		h.logger.Error("failed to update agent profile", zap.Error(err))
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeInternalError, "Failed to update agent profile", nil)
	}
	commitReceipt()
	h.publishAgentProfileEvent(ctx, events.AgentProfileUpdated, profile)
	return ws.NewResponse(msg.ID, msg.Action, assistantProfile(*profile))
}

// publishAgentProfileEvent publishes an agent profile event to the event bus.
// The payload wraps the profile in a "profile" key to match the format expected
// by existing frontend WS handlers (same format as HTTP agent settings handlers).
func (h *Handlers) publishAgentProfileEvent(ctx context.Context, eventType string, profile *agentsettingsdto.AgentProfileDTO) {
	if h.eventBus == nil || profile == nil {
		return
	}
	// Profile events can arrive before settings-agent hydration (the profile
	// still carries its owning agent ID on delete), so include the capability
	// needed by sessionless pickers, mirroring the HTTP settings publisher.
	inferenceCapable := false
	agent, err := h.agentSettingsCtrl.GetAgent(ctx, profile.AgentID)
	if err != nil {
		h.logger.Warn("failed to load agent capability for profile event", zap.Error(err))
	} else if agent != nil {
		inferenceCapable = agent.InferenceCapable
	}
	data := map[string]interface{}{
		"profile":           profile,
		"inference_capable": inferenceCapable,
	}
	if err := h.eventBus.Publish(ctx, eventType, bus.NewEvent(eventType, "mcp-handlers", data)); err != nil {
		h.logger.Error("failed to publish agent profile event",
			zap.String("event_type", eventType),
			zap.Error(err))
	}
}
