package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"strings"

	"github.com/kandev/kandev/internal/github"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	wf "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

const githubSettingsKind = "github_settings"

func (h *Handlers) holdGitHubSettings(ctx context.Context, msg *ws.Message, req settingsUpdateRequest) (*ws.Message, error) {
	p, ok := mcpscope.PrincipalFromContext(ctx)
	if !ok || !holdsInteractiveSurface(p.Surface) {
		return nil, nil
	}
	reader, ok := h.settingsOperations.(integrationSettingsReader)
	if !ok || p.WorkspaceID == "" || req.Target.WorkspaceID == nil || *req.Target.WorkspaceID != p.WorkspaceID || h.settingsOperations.AuthorizeSettingsMutation(ctx, req.Target, req.Changes) != nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeForbidden, "workspace management permission required", nil)
	}
	fields, valid := h.repositorySettingsFields(req)
	if !valid {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "duplicate GitHub setting", nil)
	}
	value, err := reader.ReadIntegrationForConfirmation(ctx, req.Target)
	current, ok := value.(*github.WorkspaceSettings)
	if err != nil || !ok || current == nil || current.WorkspaceID != p.WorkspaceID {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeForbidden, "GitHub settings unavailable", nil)
	}
	preview := settingsPreview{target: wf.HoldObject{Kind: githubSettingsKind, ID: p.WorkspaceID, Name: current.GitHubHost}, version: current.ChangeVersion(), summary: "Update GitHub access and discovery"}
	access, err := githubAccessFields(req, fields)
	if err != nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "invalid GitHub scope or credential mode", nil)
	}
	if !access {
		return nil, nil
	}
	return h.reviewSettingsPreview(ctx, msg, p, preview, fields)
}

func githubAccessFields(req settingsUpdateRequest, fields []wf.HoldObject) (bool, error) {
	access := false
	for i, field := range fields {
		fields[i].Kind = "github_field"
		if field.ID == "saved_presets" || field.ID == "default_query_presets" {
			continue
		}
		access = true
		raw := req.Changes[field.ID]
		if raw == nil {
			raw = req.Changes[githubSettingsKind+"."+field.ID]
		}
		label, err := githubAccessValue(field.ID, raw)
		if err != nil {
			return false, err
		}
		fields[i].Name = label
	}
	return access, nil
}

func githubAccessValue(field string, raw json.RawMessage) (string, error) {
	switch field {
	case "repo_scope_orgs":
		var orgs []string
		if err := json.Unmarshal(raw, &orgs); err != nil {
			return "", err
		}
		return strings.Join(orgs, ", "), nil
	case "repo_scope_repos":
		var repos []github.RepoFilter
		if err := json.Unmarshal(raw, &repos); err != nil {
			return "", err
		}
		names := make([]string, 0, len(repos))
		for _, repo := range repos {
			names = append(names, repo.Owner+"/"+repo.Name)
		}
		return strings.Join(names, ", "), nil
	default:
		var mode string
		if err := json.Unmarshal(raw, &mode); err != nil {
			return "", err
		}
		return githubMode(field, strings.ToLower(strings.TrimSpace(mode)))
	}
}

func githubMode(field, mode string) (string, error) {
	if field == "task_git_credentials_mode" && (mode == github.TaskGitCredentialsModeExecutor || mode == github.TaskGitCredentialsModeManaged) {
		return mode, nil
	}
	if field == "repo_scope_mode" {
		switch mode {
		case github.RepoScopeModeAll, github.RepoScopeModeSelected, github.RepoScopeModeRepos, github.RepoScopeModeOrgs:
			return mode, nil
		}
	}
	return "", errors.New("unknown GitHub setting")
}
