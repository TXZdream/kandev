package handlers

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"slices"
	"sort"
	"time"

	"github.com/kandev/kandev/internal/authz"
	"github.com/kandev/kandev/internal/common/securityutil"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/task/contract"
	"github.com/kandev/kandev/internal/task/service"
	wf "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

const repositoryResource = "repository"
const repositorySettingsKind = "repository_settings"

type settingsPreview struct {
	target  wf.HoldObject
	version time.Time
	summary string
	system  bool
	related []wf.HoldObject
}

func executionSetting(kind string) bool {
	switch kind {
	case contract.EnvironmentSetting, contract.RepositorySetSetting, contract.RepositoryScriptSetting:
		return true
	}
	return false
}

func isRepositorySettingsHold(hold *wf.AssistantHold) bool {
	if hold.Action != ws.ActionMCPUpdateSettings || len(hold.Affected) == 0 {
		return false
	}
	kind := hold.Affected[0].Kind
	return kind == repositorySettingsKind || executionSetting(kind)
}

func (h *Handlers) holdRepositorySettings(ctx context.Context, msg *ws.Message, req settingsUpdateRequest) (*ws.Message, error) {
	p, ok := mcpscope.PrincipalFromContext(ctx)
	kind := req.Target.ResourceType
	if !ok || !holdsInteractiveSurface(p.Surface) || (kind != repositoryResource && !executionSetting(kind)) {
		return nil, nil
	}
	if err := h.settingsOperations.AuthorizeSettingsMutation(ctx, req.Target, req.Changes); err != nil {
		return settingsAuthorizationError(msg, err, "you need permission to manage the selected resource")
	}
	if !h.canEditRepositorySettings(ctx, p, req) {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeForbidden, "you need permission to manage the selected resource", nil)
	}
	preview, err := h.settingsTargetPreview(ctx, p.WorkspaceID, kind, *req.Target.ResourceID)
	if err != nil || preview.version.IsZero() {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeForbidden, "settings target unavailable", nil)
	}
	if kind == repositoryResource && string(req.Options["validate_only"]) == "true" {
		return nil, nil
	}
	fields, valid := h.repositorySettingsFields(req)
	if !valid || !h.resolveSettingFields(ctx, p.WorkspaceID, &preview, fields, req) {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "invalid settings or repository selection", nil)
	}
	if kind == contract.RepositorySetSetting && metadataOnly(fields) {
		return nil, nil
	}
	return h.reviewSettingsPreview(ctx, msg, p, preview, fields)
}

func metadataOnly(fields []wf.HoldObject) bool {
	for _, field := range fields {
		if field.ID != "name" && field.ID != "description" {
			return false
		}
	}
	return len(fields) > 0
}

func (h *Handlers) reviewSettingsPreview(ctx context.Context, msg *ws.Message, p mcpscope.Principal, preview settingsPreview, fields []wf.HoldObject) (*ws.Message, error) {
	objects := append([]wf.HoldObject{preview.target}, fields...)
	objects = append(objects, preview.related...)
	if confirmed, ok := ctx.Value(holdConfirmedKey{}).(*wf.AssistantHold); ok {
		expected := ConfirmedSettingsVersion(ctx)
		if expected == nil || !preview.version.Equal(*expected) || !slices.Equal(objects, confirmed.Affected) {
			return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeConflict, "settings changed since preview", nil)
		}
		return nil, nil
	}
	stored := *msg
	var err error
	stored.Payload, err = json.Marshal(heldSettingsChange{Request: msg.Payload, Version: preview.version})
	if err != nil {
		return nil, err
	}
	return h.storeAssistantHold(ctx, &stored, p, preview.summary, objects)
}

func (h *Handlers) canEditRepositorySettings(ctx context.Context, p mcpscope.Principal, req settingsUpdateRequest) bool {
	if p.WorkspaceID == "" || req.Target.ResourceID == nil || h.taskSvc == nil || (req.Target.WorkspaceID != nil && *req.Target.WorkspaceID != p.WorkspaceID) {
		return false
	}
	switch req.Target.ResourceType {
	case repositoryResource, contract.RepositoryScriptSetting:
		return h.taskSvc.AuthorizeWorkspaceScope(ctx, p.WorkspaceID, authz.ScopeRepositoryManage) == nil
	case contract.RepositorySetSetting:
		return h.taskSvc.AuthorizeWorkspaceScope(ctx, p.WorkspaceID, authz.ScopeWorkspaceManage) == nil
	default:
		return req.Target.ResourceType == contract.EnvironmentSetting
	}
}

var errSettingsTarget = errors.New("settings target unavailable")

func (h *Handlers) settingsTargetPreview(ctx context.Context, workspace, kind, id string) (settingsPreview, error) {
	preview := settingsPreview{target: wf.HoldObject{Kind: kind, ID: id}}
	switch kind {
	case contract.RepositoryScriptSetting:
		return h.scriptSettingsPreview(ctx, workspace, preview)
	case contract.RepositorySetSetting:
		set, err := h.taskSvc.GetRepositorySet(ctx, id)
		if err != nil || set == nil || set.WorkspaceID != workspace {
			return preview, errSettingsTarget
		}
		preview.target.Name, preview.version, preview.summary = set.Name, set.UpdatedAt, "Update repository set"
	case contract.EnvironmentSetting:
		env, err := h.taskSvc.GetEnvironment(ctx, id)
		if err != nil || env == nil {
			return preview, errSettingsTarget
		}
		preview.target.Name, preview.version, preview.summary = env.Name, env.UpdatedAt, "Update execution environment"
		preview.system = env.IsSystem
	default:
		repo, err := h.taskSvc.GetRepository(ctx, id)
		if err != nil || repo == nil || repo.WorkspaceID != workspace {
			return preview, errSettingsTarget
		}
		preview.target.Kind = repositorySettingsKind
		preview.target.Name, preview.version, preview.summary = repo.Name, repo.UpdatedAt, "Update repository settings"
	}
	return preview, nil
}

func (h *Handlers) resolveSettingFields(ctx context.Context, workspace string, preview *settingsPreview, fields []wf.HoldObject, req settingsUpdateRequest) bool {
	if preview.system {
		return len(fields) == 1 && fields[0].ID == "worktree_root"
	}
	if preview.target.Kind != contract.RepositorySetSetting {
		return true
	}
	var members []service.RepositorySetMemberInput
	withBranches := false
	for key, raw := range req.Changes {
		field, _, _ := findTargetField(h.settingsRegistry, req.Target.ResourceType, key)
		switch field.FieldPath {
		case "repository_ids":
			var ids []string
			if members != nil || json.Unmarshal(raw, &ids) != nil || len(ids) == 0 {
				return false
			}
			for _, id := range ids {
				members = append(members, service.RepositorySetMemberInput{RepositoryID: id})
			}
		case "repositories":
			dec := json.NewDecoder(bytes.NewReader(raw))
			dec.DisallowUnknownFields()
			if members != nil || dec.Decode(&members) != nil || len(members) == 0 {
				return false
			}
			withBranches = true
		}
	}
	return members == nil || h.previewSetMembers(ctx, workspace, preview, members, withBranches)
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

func (h *Handlers) scriptSettingsPreview(ctx context.Context, workspace string, preview settingsPreview) (settingsPreview, error) {
	script, err := h.taskSvc.GetRepositoryScript(ctx, preview.target.ID)
	if err != nil || script == nil {
		return preview, errSettingsTarget
	}
	repo, err := h.taskSvc.GetRepository(ctx, script.RepositoryID)
	if err != nil || repo == nil || repo.WorkspaceID != workspace {
		return preview, errSettingsTarget
	}
	preview.related = []wf.HoldObject{{Kind: "parent_repository", ID: repo.ID, Name: repo.Name}}
	preview.target.Name, preview.version, preview.summary = script.Name, script.UpdatedAt, "Update repository script"
	return preview, nil
}

func (h *Handlers) previewSetMembers(ctx context.Context, workspace string, preview *settingsPreview, members []service.RepositorySetMemberInput, withBranches bool) bool {
	repos, err := h.taskSvc.ListRepositories(ctx, workspace)
	if err != nil {
		return false
	}
	available := make(map[string]string, len(repos))
	for _, repo := range repos {
		if repo != nil && repo.WorkspaceID == workspace {
			available[repo.ID] = repo.Name
		}
	}
	for _, member := range members {
		id := member.RepositoryID
		if member.BaseBranch != "" && !securityutil.IsValidBaseBranchRef(member.BaseBranch) {
			return false
		}
		name, ok := available[id]
		if !ok {
			return false
		}
		delete(available, id)
		preview.related = append(preview.related, wf.HoldObject{Kind: "set_member", ID: id, Name: name})
		if withBranches {
			preview.related = append(preview.related, wf.HoldObject{Kind: "set_base_branch", ID: id, Name: member.BaseBranch})
		}
	}
	return true
}
