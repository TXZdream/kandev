package backendapp

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"

	"github.com/kandev/kandev/internal/github"
	mcphandlers "github.com/kandev/kandev/internal/mcp/handlers"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/settingscatalog"
	wf "github.com/kandev/kandev/internal/workflow/models"
)

const githubSettingsResource = "github_settings"
const savedPresetsField = "saved_presets"
const queryPresetsField = "default_query_presets"

type presetValues map[string]json.RawMessage

func presetValue(raw json.RawMessage) json.RawMessage {
	if len(raw) == 0 {
		return json.RawMessage("null")
	}
	var buf bytes.Buffer
	if json.Compact(&buf, raw) != nil {
		return raw
	}
	return buf.Bytes()
}

func presetDiff(current *github.WorkspaceSettings, req *github.UpdateWorkspaceSettingsRequest) (presetValues, presetValues) {
	before, after := presetValues{}, presetValues{}
	add := func(field string, old json.RawMessage, next *json.RawMessage) {
		var raw json.RawMessage
		if next != nil {
			raw = *next
		}
		old, raw = presetValue(old), presetValue(raw)
		if !bytes.Equal(old, raw) {
			before[field], after[field] = old, raw
		}
	}
	if req.SavedPresetsSet {
		add(savedPresetsField, current.SavedPresets, req.SavedPresets)
	}
	if req.DefaultQueriesSet {
		add(queryPresetsField, current.DefaultQueryPresets, req.DefaultQueryPresets)
	}
	return before, after
}

func (s *settingsOperations) saveGitHubPatch(ctx context.Context, current *github.WorkspaceSettings, req *github.UpdateWorkspaceSettingsRequest) (*github.WorkspaceSettings, error) {
	p, ok := mcpscope.PrincipalFromContext(ctx)
	if !ok {
		return s.deps.github.UpdateWorkspaceSettings(ctx, req)
	}
	if current == nil || p.WorkspaceID != req.WorkspaceID || current.WorkspaceID != req.WorkspaceID {
		return nil, wf.ErrChangeNotFound
	}
	if version := mcphandlers.ConfirmedSettingsVersion(ctx); version != nil {
		req.ExpectedVersion = version
		return s.deps.github.UpdateWorkspaceSettings(ctx, req)
	}
	if req.TaskGitCredentialsMode != nil || req.RepoScopeMode != nil || req.RepoScopeOrgs != nil || req.RepoScopeRepos != nil {
		return s.deps.github.UpdateWorkspaceSettings(ctx, req)
	}
	if s.deps.workflow == nil {
		return nil, errors.New("preset journal unavailable")
	}
	before, after := presetDiff(current, req)
	if len(after) == 0 {
		return current, nil
	}
	version := current.ChangeVersion()
	req.ExpectedVersion = &version
	saved, err := s.deps.github.UpdateWorkspaceSettings(ctx, req)
	if err != nil {
		return nil, err
	}
	s.deps.workflow.RecordResourceChange(ctx, wf.ResourceChange{
		Kind: wf.ChangeKindGitHubPresets, WorkspaceID: p.WorkspaceID, ContainerID: p.WorkspaceID, ResourceID: presetResource(saved), Before: before, After: after,
	})
	return saved, nil
}

func (s *settingsOperations) undoGitHubPresets(ctx context.Context, c *wf.WorkspaceChange) error {
	var before, after presetValues
	if c.ContainerID != c.WorkspaceID || json.Unmarshal(c.Before, &before) != nil || json.Unmarshal(c.After, &after) != nil || len(before) == 0 {
		return wf.ErrChangeNotFound
	}
	target := settingscatalog.ResourceTarget{ResourceType: githubSettingsResource, WorkspaceID: &c.WorkspaceID}
	if err := s.authorizeSettingsMutation(ctx, target, before); err != nil {
		return err
	}
	current, err := s.deps.github.GetWorkspaceSettings(ctx, c.WorkspaceID)
	if err != nil {
		return err
	}
	if current == nil || current.WorkspaceID != c.WorkspaceID || current.ChangeVersion().IsZero() || presetResource(current) != c.ResourceID {
		return wf.ErrChangeResourceChanged
	}
	req, err := restorePresets(current, before, after)
	if err != nil {
		return err
	}
	_, err = s.deps.github.UpdateWorkspaceSettings(ctx, req)
	if errors.Is(err, github.ErrWorkspaceSettingsConflict) {
		return wf.ErrChangeResourceChanged
	}
	return err
}

func restorePresets(current *github.WorkspaceSettings, before, after presetValues) (*github.UpdateWorkspaceSettingsRequest, error) {
	version := current.ChangeVersion()
	req := &github.UpdateWorkspaceSettingsRequest{WorkspaceID: current.WorkspaceID, ExpectedVersion: &version}
	for key := range before {
		var raw json.RawMessage
		switch key {
		case savedPresetsField:
			raw = current.SavedPresets
			if err := decodeGitHubRawChange(before, key, &req.SavedPresets, &req.SavedPresetsSet); err != nil {
				return nil, err
			}
		case queryPresetsField:
			raw = current.DefaultQueryPresets
			if err := decodeGitHubRawChange(before, key, &req.DefaultQueryPresets, &req.DefaultQueriesSet); err != nil {
				return nil, err
			}
		default:
			return nil, wf.ErrChangeNotFound
		}
		if !bytes.Equal(presetValue(raw), after[key]) {
			return nil, wf.ErrChangeResourceChanged
		}
	}
	return req, nil
}

func presetResource(settings *github.WorkspaceSettings) string {
	return "github-presets:" + connectionKey(settings.WorkspaceID, settings.GitHubHost, settings.CreatedAt.UTC().String())
}
