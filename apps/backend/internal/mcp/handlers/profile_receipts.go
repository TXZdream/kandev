package handlers

import (
	"context"
	"encoding/json"
	"errors"

	agentctrl "github.com/kandev/kandev/internal/agent/settings/controller"
	agentdto "github.com/kandev/kandev/internal/agent/settings/dto"
	"github.com/kandev/kandev/internal/agent/settings/store"
	"github.com/kandev/kandev/internal/events"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/settingscatalog"
	wfmodels "github.com/kandev/kandev/internal/workflow/models"
)

const agentProfileResource = "agent_profile"

func (h *Handlers) registerProfileInverse() {
	if h.workflowSvc != nil && h.agentSettingsCtrl != nil {
		h.workflowSvc.RegisterChangeInverse(wfmodels.ChangeKindAgentProfile, h.undoProfileEdit)
		h.workflowSvc.RegisterChangeInverse(wfmodels.ChangeKindAgentMCP, h.undoAgentSwitch)
		if h.mcpConfigSvc != nil {
			h.workflowSvc.RegisterChangeInverse(wfmodels.ChangeKindMCPEnabled, h.undoMCPEnabled)
		}
	}
}

func (h *Handlers) observeProfileEdit(ctx context.Context, target settingscatalog.ResourceTarget) (context.Context, func()) {
	if confirmed, ok := ctx.Value(confirmedProfileKey{}).(heldProfileCall); ok && target.ResourceType == agentProfileResource {
		return store.WithProfileVersion(ctx, confirmed.Version), func() {}
	}
	principal, ok := mcpscope.PrincipalFromContext(ctx)
	if !ok || !holdsInteractiveSurface(principal.Surface) || principal.WorkspaceID == "" ||
		h.workflowSvc == nil || target.ResourceType != agentProfileResource || target.ResourceID == nil {
		return ctx, func() {}
	}
	edit := &agentctrl.ProfileEdit{WorkspaceID: principal.WorkspaceID}
	return agentctrl.WithProfileEdit(ctx, edit), func() {
		if len(edit.After.Fields) == 0 {
			return
		}
		h.workflowSvc.RecordResourceChange(ctx, wfmodels.ResourceChange{
			WorkspaceID: principal.WorkspaceID, ContainerID: principal.WorkspaceID, ResourceID: *target.ResourceID,
			Kind: wfmodels.ChangeKindAgentProfile, Before: edit.Before, After: edit.After,
		})
	}
}

func profileTarget(id string) settingscatalog.ResourceTarget {
	return settingscatalog.ResourceTarget{ResourceType: agentProfileResource, ResourceID: &id}
}

func (h *Handlers) undoProfileEdit(ctx context.Context, change *wfmodels.WorkspaceChange) error {
	raw, expected, err := h.authorizedProfileRestore(ctx, change)
	if err != nil {
		return err
	}
	var req agentdto.ProfileUpdateRequest
	if err := json.Unmarshal(raw, &req); err != nil {
		return err
	}
	req.ID = change.ResourceID
	if err := req.Validate(); err != nil {
		return err
	}
	edit := &agentctrl.ProfileEdit{WorkspaceID: change.WorkspaceID, Expected: expected}
	restored, err := h.agentSettingsCtrl.UpdateProfile(agentctrl.WithProfileEdit(ctx, edit), agentctrl.UpdateProfileRequestFromDTO(req))
	if errors.Is(err, store.ErrProfileChanged) || errors.Is(err, agentctrl.ErrAgentProfileNotFound) {
		return wfmodels.ErrChangeResourceChanged
	}
	if err != nil {
		return err
	}
	h.publishAgentProfileEvent(ctx, events.AgentProfileUpdated, restored)
	return nil
}

func (h *Handlers) authorizedProfileRestore(ctx context.Context, change *wfmodels.WorkspaceChange) ([]byte, map[string]any, error) {
	var before, after agentctrl.ProfileDefaults
	if h.settingsOperations == nil || json.Unmarshal(change.Before, &before) != nil || json.Unmarshal(change.After, &after) != nil ||
		len(before.Fields) == 0 || len(before.Fields) != len(after.Fields) {
		return nil, nil, wfmodels.ErrChangeNotFound
	}
	raw, err := json.Marshal(before.Fields)
	if err != nil {
		return nil, nil, err
	}
	var changes map[string]json.RawMessage
	if err := json.Unmarshal(raw, &changes); err != nil {
		return nil, nil, err
	}
	for field := range changes {
		if _, ok := after.Fields[field]; !ok {
			return nil, nil, wfmodels.ErrChangeNotFound
		}
	}
	if err := h.settingsOperations.AuthorizeSettingsMutation(ctx, profileTarget(change.ResourceID), changes); err != nil {
		return nil, nil, wfmodels.ErrChangeNotFound
	}
	return raw, after.Fields, nil
}
