package handlers

import (
	"context"
	"encoding/json"
	"sort"
	"time"

	"github.com/kandev/kandev/internal/authz"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/task/models"
	wf "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

const repositoryResource = "repository"
const repositorySettingsKind = "repository_settings"

func isRepositorySettingsHold(hold *wf.AssistantHold) bool {
	return hold.Action == ws.ActionMCPUpdateSettings && len(hold.Affected) > 0 && hold.Affected[0].Kind == repositorySettingsKind
}

func (h *Handlers) holdRepositorySettings(ctx context.Context, msg *ws.Message, req settingsUpdateRequest) (*ws.Message, error) {
	p, ok := mcpscope.PrincipalFromContext(ctx)
	if req.Target.ResourceType != repositoryResource || !ok || !holdsInteractiveSurface(p.Surface) {
		return nil, nil
	}
	if !h.canEditRepositorySettings(ctx, p, req) {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeForbidden, "you need permission to manage repositories in this workspace", nil)
	}
	repo, err := h.taskSvc.GetRepository(ctx, *req.Target.ResourceID)
	if err != nil || repo == nil || repo.WorkspaceID != p.WorkspaceID || repo.ID != *req.Target.ResourceID {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeForbidden, "repository unavailable in this workspace", nil)
	}
	if string(req.Options["validate_only"]) == "true" {
		return nil, nil
	}
	if confirmed, ok := ctx.Value(holdConfirmedKey{}).(*wf.AssistantHold); ok {
		expected := ConfirmedSettingsVersion(ctx)
		if !matchesRepositoryApproval(confirmed, repo, expected) {
			return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeConflict, "repository changed since preview", nil)
		}
		return nil, nil
	}
	fields, valid := h.repositorySettingsFields(req)
	if !valid || repo.UpdatedAt.IsZero() {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "invalid repository settings", nil)
	}
	stored := *msg
	stored.Payload, err = json.Marshal(heldSettingsChange{Request: msg.Payload, Version: repo.UpdatedAt})
	if err != nil {
		return nil, err
	}
	target := wf.HoldObject{Kind: repositorySettingsKind, ID: repo.ID, Name: repo.Name}
	return h.storeAssistantHold(ctx, &stored, p, "Update repository settings", append([]wf.HoldObject{target}, fields...))
}

func matchesRepositoryApproval(hold *wf.AssistantHold, repo *models.Repository, expected *time.Time) bool {
	return isRepositorySettingsHold(hold) && hold.Affected[0].ID == repo.ID && expected != nil && repo.UpdatedAt.Equal(*expected)
}

func (h *Handlers) canEditRepositorySettings(ctx context.Context, p mcpscope.Principal, req settingsUpdateRequest) bool {
	return p.WorkspaceID != "" && req.Target.ResourceID != nil && (req.Target.WorkspaceID == nil || *req.Target.WorkspaceID == p.WorkspaceID) &&
		h.taskSvc != nil && h.taskSvc.AuthorizeWorkspaceScope(ctx, p.WorkspaceID, authz.ScopeRepositoryManage) == nil &&
		h.settingsOperations.AuthorizeSettingsMutation(ctx, req.Target, req.Changes) == nil
}

func (h *Handlers) repositorySettingsFields(req settingsUpdateRequest) ([]wf.HoldObject, bool) {
	fields := make([]wf.HoldObject, 0, len(req.Changes))
	seen := map[string]bool{}
	for key := range req.Changes {
		field, _, ok := findTargetField(h.settingsRegistry, req.Target.ResourceType, key)
		if !ok || seen[field.FieldPath] {
			return nil, false
		}
		seen[field.FieldPath] = true
		fields = append(fields, wf.HoldObject{Kind: "repository_field", ID: field.FieldPath})
	}
	sort.Slice(fields, func(i, j int) bool { return fields[i].ID < fields[j].ID })
	return fields, true
}
