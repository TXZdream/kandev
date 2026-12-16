package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/kandev/kandev/internal/task/dto"
	"github.com/kandev/kandev/internal/task/models"
	"github.com/kandev/kandev/internal/task/repository/repoerrors"
	"github.com/kandev/kandev/internal/task/service"
	ws "github.com/kandev/kandev/pkg/websocket"
	"go.uber.org/zap"
)

const allowUserNamespacesProfileConfigKey = "allow_user_namespaces"

// Container network placement keys. Spelled out rather than imported from
// internal/agent/runtime/lifecycle, which this tier must not depend on
// directly; the test asserts they still match the runtime's canonical names.
const (
	dockerNetworkProfileConfigKey            = "docker_network"
	dockerNetworkGwPriorityProfileConfigKey  = "docker_network_gw_priority"
	dockerAdditionalNetworksProfileConfigKey = "docker_additional_networks"
)

// operatorOnlyConfigKeys are executor profile Config keys that the
// agent-exposed MCP tools (create_executor_profile, update_executor_profile)
// must reject. These keys can only be set through the operator HTTP/WS API.
// This is a narrow security guard: it prevents self-enablement of container
// security relaxations from within a task, without widening the surface onto
// the operator path (which already exposes prepare_script — strictly more
// powerful).
var operatorOnlyConfigKeys = []string{
	allowUserNamespacesProfileConfigKey,
	// Network placement decides what a task container can reach: an internal
	// network denies egress, a macvlan gives it an address on the operator's
	// physical LAN. An agent that set these on a profile it creates would be
	// choosing its own containment. A prepare script cannot cross that
	// boundary, so the "prepare_script is strictly more powerful" reasoning
	// above does not cover them.
	dockerNetworkProfileConfigKey,
	dockerNetworkGwPriorityProfileConfigKey,
	dockerAdditionalNetworksProfileConfigKey,
}

// rejectOperatorConfigKeys returns an error if the config map contains any
// key that is reserved for the operator path. The error names the offending
// key and returns ws.ErrorCodeValidation.
func rejectOperatorConfigKeys(config map[string]string) error {
	var offending []string
	for _, key := range operatorOnlyConfigKeys {
		if _, ok := config[key]; ok {
			offending = append(offending, key)
		}
	}
	if len(offending) > 0 {
		return fmt.Errorf("config key(s) reserved for operator: %s", strings.Join(offending, ", "))
	}
	return nil
}

func preserveOperatorConfigKeys(config, current map[string]string) map[string]string {
	preserved := make(map[string]string, len(config)+len(operatorOnlyConfigKeys))
	for key, value := range config {
		preserved[key] = value
	}
	for _, key := range operatorOnlyConfigKeys {
		if value, ok := current[key]; ok {
			preserved[key] = value
		}
	}
	return preserved
}

// PrepareExecutorProfileConfig binds a replacement to the snapshot that
// supplied its operator-managed settings.
func PrepareExecutorProfileConfig(request *service.UpdateExecutorProfileRequest, current *models.ExecutorProfile) error {
	if err := rejectOperatorConfigKeys(request.Config); err != nil {
		return err
	}
	request.Config = preserveOperatorConfigKeys(request.Config, current.Config)
	if request.ExpectedUpdatedAt == nil {
		request.ExpectedUpdatedAt = &current.UpdatedAt
	}
	return nil
}

// FilterAssistantProfileConfig removes operator-managed keys and internal
// vault references from a decoded settings response.
func FilterAssistantProfileConfig(config map[string]any) {
	for key, value := range config {
		text, _ := value.(string)
		if _, secret := models.ExecutorProfileSecretID(text); secret || slices.Contains(operatorOnlyConfigKeys, key) {
			delete(config, key)
		}
	}
}

func assistantExecutorProfile(profile *models.ExecutorProfile) dto.ExecutorProfileDTO {
	projected := dto.FromExecutorProfile(profile)
	for _, key := range operatorOnlyConfigKeys {
		delete(projected.Config, key)
	}
	projected.EnvVars = slices.Clone(projected.EnvVars)
	for i := range projected.EnvVars {
		if projected.EnvVars[i].Value != "" {
			projected.EnvVars[i].Value = assistantRedactedValue
		}
	}
	return projected
}

func (h *Handlers) handleListExecutors(ctx context.Context, msg *ws.Message) (*ws.Message, error) {
	executors, err := h.taskSvc.ListExecutors(ctx)
	if err != nil {
		h.logger.Error("failed to list executors", zap.Error(err))
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeInternalError, "Failed to list executors", nil)
	}

	profiles, err := h.taskSvc.ListAllExecutorProfiles(ctx)
	if err != nil {
		h.logger.Error("failed to list executor profiles for executor listing", zap.Error(err))
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeInternalError, "Failed to list executor profiles", nil)
	}
	profilesByExecutor := make(map[string][]dto.ExecutorProfileDTO, len(executors))
	for _, profile := range profiles {
		profilesByExecutor[profile.ExecutorID] = append(profilesByExecutor[profile.ExecutorID], assistantExecutorProfile(profile))
	}

	dtos := make([]dto.ExecutorDTO, 0, len(executors))
	for _, executor := range executors {
		executorDTO := dto.FromExecutor(executor)
		executorDTO.Config = nil
		executorDTO.Profiles = profilesByExecutor[executor.ID]
		dtos = append(dtos, executorDTO)
	}

	return ws.NewResponse(msg.ID, msg.Action, dto.ListExecutorsResponse{Executors: dtos, Total: len(dtos)})
}

func (h *Handlers) handleListExecutorProfiles(ctx context.Context, msg *ws.Message) (*ws.Message, error) {
	return h.handleListByField(ctx, msg, "executor_id", "failed to list executor profiles", "Failed to list executor profiles",
		func(ctx context.Context, executorID string) (any, error) {
			profiles, err := h.taskSvc.ListExecutorProfiles(ctx, executorID)
			if err != nil {
				return nil, err
			}
			dtos := make([]dto.ExecutorProfileDTO, 0, len(profiles))
			for _, p := range profiles {
				dtos = append(dtos, assistantExecutorProfile(p))
			}
			return dto.ListExecutorProfilesResponse{Profiles: dtos, Total: len(dtos)}, nil
		})
}

func (h *Handlers) handleCreateExecutorProfile(ctx context.Context, msg *ws.Message) (*ws.Message, error) {
	var req struct {
		OwnerUserID   string                 `json:"owner_user_id,omitzero"`
		ExecutorID    string                 `json:"executor_id"`
		Name          string                 `json:"name"`
		McpPolicy     string                 `json:"mcp_policy"`
		Config        map[string]string      `json:"config"`
		PrepareScript string                 `json:"prepare_script"`
		CleanupScript string                 `json:"cleanup_script"`
		EnvVars       []models.ProfileEnvVar `json:"env_vars"`
	}
	if err := json.Unmarshal(msg.Payload, &req); err != nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeBadRequest, "Invalid payload: "+err.Error(), nil)
	}
	if req.ExecutorID == "" {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "executor_id is required", nil)
	}
	if req.Name == "" {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "name is required", nil)
	}

	if err := rejectOperatorConfigKeys(req.Config); err != nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, err.Error(), nil)
	}

	if expected, ok := ctx.Value(confirmedSettingsVersionKey{}).(time.Time); ok {
		executor, err := h.taskSvc.GetExecutor(ctx, req.ExecutorID)
		if err != nil || !executor.UpdatedAt.Equal(expected) {
			return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "executor changed before confirmation", nil)
		}
	}
	profile, err := h.taskSvc.CreateExecutorProfile(ctx, &service.CreateExecutorProfileRequest{
		OwnerUserID:   req.OwnerUserID,
		ExecutorID:    req.ExecutorID,
		Name:          req.Name,
		McpPolicy:     req.McpPolicy,
		Config:        req.Config,
		PrepareScript: req.PrepareScript,
		CleanupScript: req.CleanupScript,
		EnvVars:       req.EnvVars,
	})
	if err != nil {
		if code := executorOwnershipCode(err); code != "" {
			return ws.NewError(msg.ID, msg.Action, code, "Executor configuration unavailable", nil)
		}
		h.logger.Error("failed to create executor profile", zap.Error(err))
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeInternalError, "Failed to create executor profile: "+err.Error(), nil)
	}
	return ws.NewResponse(msg.ID, msg.Action, assistantExecutorProfile(profile))
}

func (h *Handlers) handleUpdateExecutorProfile(ctx context.Context, msg *ws.Message) (*ws.Message, error) {
	var req struct {
		OwnerUserID   models.OptionalOwner   `json:"owner_user_id,omitzero"`
		ProfileID     string                 `json:"profile_id"`
		Name          *string                `json:"name"`
		McpPolicy     *string                `json:"mcp_policy"`
		Config        map[string]string      `json:"config"`
		PrepareScript *string                `json:"prepare_script"`
		CleanupScript *string                `json:"cleanup_script"`
		EnvVars       []models.ProfileEnvVar `json:"env_vars"`
	}
	if err := json.Unmarshal(msg.Payload, &req); err != nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeBadRequest, "Invalid payload: "+err.Error(), nil)
	}
	if req.ProfileID == "" {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "profile_id is required", nil)
	}

	if err := rejectOperatorConfigKeys(req.Config); err != nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, err.Error(), nil)
	}
	// MCP updates rewrite the full profile row, so every update needs the
	// profile version observed before the request's fields are applied.
	current, err := h.taskSvc.GetExecutorProfile(ctx, req.ProfileID)
	if err != nil {
		if code := executorOwnershipCode(err); code != "" {
			return ws.NewError(msg.ID, msg.Action, code, "Executor configuration unavailable", nil)
		}

		h.logger.Error("failed to load executor profile before MCP update", zap.Error(err))
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeInternalError, "Failed to update executor profile: "+err.Error(), nil)
	}
	if req.Config != nil {
		req.Config = preserveOperatorConfigKeys(req.Config, current.Config)
	}
	if expected, ok := ctx.Value(confirmedSettingsVersionKey{}).(time.Time); ok && !current.UpdatedAt.Equal(expected) {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "executor profile changed before confirmation", nil)
	}
	expectedUpdatedAt := &current.UpdatedAt

	profile, err := h.taskSvc.UpdateExecutorProfile(ctx, req.ProfileID, &service.UpdateExecutorProfileRequest{
		OwnerUserID:       req.OwnerUserID,
		Name:              req.Name,
		McpPolicy:         req.McpPolicy,
		Config:            req.Config,
		PrepareScript:     req.PrepareScript,
		CleanupScript:     req.CleanupScript,
		EnvVars:           req.EnvVars,
		ExpectedUpdatedAt: expectedUpdatedAt,
	})
	if err != nil {
		if code := executorOwnershipCode(err); code != "" {
			return ws.NewError(msg.ID, msg.Action, code, "Executor configuration unavailable", nil)
		}
		h.logger.Error("failed to update executor profile", zap.Error(err))
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeInternalError, "Failed to update executor profile: "+err.Error(), nil)
	}
	return ws.NewResponse(msg.ID, msg.Action, assistantExecutorProfile(profile))
}

func (h *Handlers) handleDeleteExecutorProfile(ctx context.Context, msg *ws.Message) (*ws.Message, error) {
	return h.handleDeleteByField(ctx, msg, "profile_id", "failed to delete executor profile", "Failed to delete executor profile",
		func(ctx context.Context, id string) error { return h.taskSvc.DeleteExecutorProfile(ctx, id) })
}

func executorOwnershipCode(err error) string {
	switch {
	case errors.Is(err, repoerrors.ErrExecutorProfileNotFound), errors.Is(err, models.ErrExecutorNotFound):
		return ws.ErrorCodeNotFound
	case errors.Is(err, service.ErrForbidden):
		return ws.ErrorCodeForbidden
	case errors.Is(err, models.ErrExecutorOwnershipChanged):
		return ws.ErrorCodeConflict
	case errors.Is(err, models.ErrExecutorOwnershipInvalid):
		return ws.ErrorCodeValidation
	}
	return ""
}
