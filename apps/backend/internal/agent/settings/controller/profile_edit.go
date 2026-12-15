package controller

import (
	"context"
	"time"

	"github.com/kandev/kandev/internal/agent/settings/dto"
	"github.com/kandev/kandev/internal/agent/settings/models"
	"github.com/kandev/kandev/internal/agent/settings/store"
)

// ProfileDefaults contains only non-secret values safe for workspace receipts.
type ProfileDefaults struct {
	Name   string         `json:"profile_name"`
	Fields map[string]any `json:"fields"`
}

func profileDefaults(p *dto.AgentProfileDTO) ProfileDefaults {
	return ProfileDefaults{Name: p.Name, Fields: map[string]any{
		"name": p.Name, "model": p.Model, "fallback_model": p.FallbackModel,
		"auto_fallback": p.AutoFallback, "require_exact_model": p.RequireExactModel,
		"allow_indexing": p.AllowIndexing, "auto_approve": p.AutoApprove,
		"cli_passthrough": p.CLIPassthrough, "enabled": p.Enabled,
		"cursor_mcp_auth_enabled": p.CursorMCPAuthEnabled, "cursor_plugins_mcp_enabled": p.CursorPluginsMCPEnabled,
	}}
}

// ProfileReceiptField reports whether undo can restore this preference.
func ProfileReceiptField(field string) bool {
	_, ok := profileDefaults(&dto.AgentProfileDTO{}).Fields[field]
	return ok
}

// ProfilePreview returns only the identity and revision needed for approval.
func (c *Controller) ProfilePreview(ctx context.Context, workspaceID, id string) (string, time.Time, error) {
	profile, err := c.repo.GetAgentProfile(ctx, id)
	if err != nil || profile == nil || (profile.WorkspaceID != "" && profile.WorkspaceID != workspaceID) {
		return "", time.Time{}, ErrAgentProfileNotFound
	}
	return profile.Name, profile.UpdatedAt, nil
}

type profileEditKey struct{}

// ProfileEdit scopes one observed update to its caller. Expected contains
// only fields being restored, so later unrelated edits survive undo.
type ProfileEdit struct {
	WorkspaceID string
	Expected    map[string]any
	Before      ProfileDefaults
	After       ProfileDefaults
}

func WithProfileEdit(ctx context.Context, edit *ProfileEdit) context.Context {
	return context.WithValue(ctx, profileEditKey{}, edit)
}

func observeProfile(ctx context.Context, profile *models.AgentProfile) (context.Context, error) {
	edit, ok := ctx.Value(profileEditKey{}).(*ProfileEdit)
	if !ok {
		return ctx, nil
	}
	if profile.WorkspaceID != "" && profile.WorkspaceID != edit.WorkspaceID {
		return ctx, ErrAgentProfileNotFound
	}
	current := toProfileDTO(profile)
	edit.Before = profileDefaults(&current)
	for key, want := range edit.Expected {
		if value, exists := edit.Before.Fields[key]; !exists || value != want {
			return ctx, store.ErrProfileChanged
		}
	}
	return store.WithProfileVersion(ctx, profile.UpdatedAt), nil
}

func recordProfileResult(ctx context.Context, result *dto.AgentProfileDTO) {
	edit, ok := ctx.Value(profileEditKey{}).(*ProfileEdit)
	if !ok {
		return
	}
	edit.After = profileDefaults(result)
	for key, before := range edit.Before.Fields {
		if before == edit.After.Fields[key] {
			delete(edit.Before.Fields, key)
			delete(edit.After.Fields, key)
		}
	}
}

// AgentPreview excludes profile values, launcher configuration and local paths.
type AgentPreview struct {
	ID          string
	Name        string
	SupportsMCP bool
	UpdatedAt   time.Time
}

func (c *Controller) AgentPreview(ctx context.Context, workspaceID, id string) (AgentPreview, error) {
	agent, err := c.repo.GetAgent(ctx, id)
	if err != nil || agent == nil || (agent.WorkspaceID != nil && *agent.WorkspaceID != "" && *agent.WorkspaceID != workspaceID) {
		return AgentPreview{}, ErrAgentNotFound
	}
	return AgentPreview{agent.ID, agent.Name, agent.SupportsMCP, agent.UpdatedAt}, nil
}
