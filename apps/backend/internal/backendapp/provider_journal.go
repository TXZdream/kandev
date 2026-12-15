package backendapp

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/kandev/kandev/internal/jira"
	"github.com/kandev/kandev/internal/linear"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/sentry"
	"github.com/kandev/kandev/internal/settingscatalog"
	wf "github.com/kandev/kandev/internal/workflow/models"
)

type providerDefault struct {
	Kind       string `json:"kind"`
	Instance   string `json:"instance,omitempty"`
	Connection string `json:"connection"`
	Field      string `json:"field"`
	Value      string `json:"value"`
}

func (s *settingsOperations) registerProviderInverse() {
	if s.deps.workflow != nil {
		s.deps.workflow.RegisterChangeInverse(wf.ChangeKindIntegrationDefault, s.undoProviderDefault)
		s.deps.workflow.RegisterChangeInverse(wf.ChangeKindGitHubPresets, s.undoGitHubPresets)
	}
}

func (d providerDefault) resource(workspace string) string {
	if d.Instance != "" {
		return d.Kind + ":" + d.Instance
	}
	return d.Kind + ":" + workspace
}

// Connection identity excludes polling results and token refresh timestamps.
func connectionKey(parts ...string) string {
	raw, _ := json.Marshal(parts)
	return fmt.Sprintf("%x", sha256.Sum256(raw))
}

type swapDefault func(context.Context, string) (bool, error)

func (s *settingsOperations) providerDefault(ctx context.Context, target settingscatalog.ResourceTarget) (providerDefault, swapDefault, error) {
	d := providerDefault{Kind: target.ResourceType}
	current, err := s.integrationSettingsValue(ctx, target)
	if err != nil {
		return d, nil, err
	}
	workspace := requireWorkspaceTarget(target)
	switch v := current.(type) {
	case *jira.JiraConfig:
		if v != nil && v.WorkspaceID == workspace {
			d.Field, d.Value = "defaultProjectKey", v.DefaultProjectKey
			d.Connection = connectionKey(v.SiteURL, v.CloudID, v.AuthMethod, v.Email, v.CreatedAt.UTC().String())
			return d, func(ctx context.Context, value string) (bool, error) {
				return s.deps.jira.SwapDefaultProject(ctx, v, value)
			}, nil
		}
	case *linear.LinearConfig:
		if v != nil && v.WorkspaceID == workspace {
			d.Field, d.Value = "defaultTeamKey", v.DefaultTeamKey
			d.Connection = connectionKey(v.AuthMethod, v.CreatedAt.UTC().String())
			return d, func(ctx context.Context, value string) (bool, error) {
				return s.deps.linear.SwapDefaultTeam(ctx, v, value)
			}, nil
		}
	case *sentry.SentryConfig:
		if v != nil && v.WorkspaceID == workspace && v.ID == requireResourceTarget(target) {
			d.Field, d.Value, d.Instance = "name", v.Name, v.ID
			d.Connection = connectionKey(v.URL, v.AuthMethod, v.CreatedAt.UTC().String())
			return d, func(ctx context.Context, value string) (bool, error) {
				return s.deps.sentry.SwapInstanceName(ctx, v, value)
			}, nil
		}
	}
	return d, nil, wf.ErrChangeResourceChanged
}

func (s *settingsOperations) updateProviderDefault(ctx context.Context, target settingscatalog.ResourceTarget, changes map[string]json.RawMessage) (any, error) {
	workspace := requireWorkspaceTarget(target)
	p, assistant := mcpscope.PrincipalFromContext(ctx)
	if workspace == "" || (assistant && (p.WorkspaceID != workspace || s.deps.workflow == nil)) {
		return nil, errors.New("integration workspace unavailable")
	}
	before, swap, err := s.providerDefault(ctx, target)
	if err != nil {
		return nil, err
	}
	after := before
	var value *string
	if len(changes) != 1 || json.Unmarshal(changes[before.Field], &value) != nil || value == nil {
		return nil, errors.New("invalid provider default")
	}
	after.Value = strings.TrimSpace(*value)
	if before != after {
		if err = applyProviderDefault(ctx, swap, after.Value); err != nil {
			return nil, err
		}
		if assistant {
			s.deps.workflow.RecordResourceChange(ctx, wf.ResourceChange{
				WorkspaceID: workspace, ContainerID: workspace, ResourceID: before.resource(workspace), Kind: wf.ChangeKindIntegrationDefault, Before: before, After: after,
			})
		}
	}
	return map[string]any{"target": target, "accepted_fields": changePaths(changes), "source": target.ResourceType, "settings": map[string]string{after.Field: after.Value}}, nil
}

func applyProviderDefault(ctx context.Context, swap swapDefault, next string) error {
	changed, err := swap(ctx, next)
	if err != nil {
		return err
	}
	if !changed {
		return wf.ErrChangeResourceChanged
	}
	return nil
}

func (s *settingsOperations) undoProviderDefault(ctx context.Context, c *wf.WorkspaceChange) error {
	var before, after providerDefault
	if json.Unmarshal(c.Before, &before) != nil || json.Unmarshal(c.After, &after) != nil || c.ContainerID != c.WorkspaceID || after.resource(c.WorkspaceID) != c.ResourceID {
		return wf.ErrChangeNotFound
	}
	target := settingscatalog.ResourceTarget{ResourceType: after.Kind, WorkspaceID: &c.WorkspaceID}
	if after.Instance != "" {
		target.ResourceID = &after.Instance
	}
	if err := s.authorizeSettingsMutation(ctx, target, map[string]json.RawMessage{after.Field: nil}); err != nil {
		return err
	}
	current, swap, err := s.providerDefault(ctx, target)
	if err != nil {
		return err
	}
	if current != after {
		return wf.ErrChangeResourceChanged
	}
	err = applyProviderDefault(ctx, swap, before.Value)
	if errors.Is(err, sentry.ErrDuplicateInstanceName) {
		return wf.ErrChangeResourceChanged
	}
	return err
}
