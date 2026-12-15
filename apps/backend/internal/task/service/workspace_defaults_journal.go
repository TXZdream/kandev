package service

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"reflect"

	"github.com/kandev/kandev/internal/task/models"
	"github.com/kandev/kandev/internal/task/repository/repoerrors"
	wfmodels "github.com/kandev/kandev/internal/workflow/models"
)

// workspaceDefaultsSnapshot is one side of a workspace.defaults change. Names
// are kept so the receipt renders without further reads.
type workspaceDefaultsSnapshot struct {
	models.WorkspaceSettings
	WorkspaceName                 string `json:"workspace_name"`
	DefaultAgentProfileName       string `json:"default_agent_profile_name,omitempty"`
	DefaultConfigAgentProfileName string `json:"default_config_agent_profile_name,omitempty"`
	DefaultExecutorName           string `json:"default_executor_name,omitempty"`
	DefaultEnvironmentName        string `json:"default_environment_name,omitempty"`
}

// UpdateWorkspaceWithChange updates a workspace and returns the journaled
// change when its settings changed.
func (s *Service) UpdateWorkspaceWithChange(
	ctx context.Context, id string, req *UpdateWorkspaceRequest,
) (*models.Workspace, *wfmodels.WorkspaceChange, error) {
	if req.ACPIdleTimeoutMinutes != nil && *req.ACPIdleTimeoutMinutes <= 0 {
		return nil, nil, fmt.Errorf("%w: must be greater than zero", ErrWorkspaceIdleTimeoutInvalid)
	}
	workspace, err := s.workspaces.GetWorkspace(ctx, id)
	if err != nil {
		return nil, nil, err
	}
	if err := s.requireWorkspaceManage(ctx, workspace); err != nil {
		return nil, nil, err
	}
	if req.ExpectedUpdatedAt != nil && !workspace.UpdatedAt.Equal(*req.ExpectedUpdatedAt) {
		return nil, nil, repoerrors.ErrTaskVersionConflict
	}

	after, err := s.applyWorkspaceUpdate(ctx, workspace, req)
	if err != nil || s.workflowChangeJournal == nil || wfmodels.JournalDisabled(ctx) {
		return after, nil, err
	}
	beforeFields, afterFields := changedWorkspaceSettings(workspace, after, req)
	if beforeFields == (models.WorkspaceSettings{}) {
		return after, nil, nil
	}
	change := s.workflowChangeJournal.RecordResourceChange(ctx, wfmodels.ResourceChange{
		WorkspaceID: after.ID,
		Kind:        wfmodels.ChangeKindWorkspaceDefaults,
		ContainerID: after.ID,
		ResourceID:  after.ID,
		Before:      s.workspaceDefaultsSnapshot(ctx, workspace.Name, beforeFields),
		After:       s.workspaceDefaultsSnapshot(ctx, after.Name, afterFields),
	})
	return after, change, nil
}

func selectedWorkspaceSettings(w *models.Workspace, req *UpdateWorkspaceRequest) models.WorkspaceSettings {
	selected := func(input, value *string) *string {
		if input == nil {
			return nil
		}
		if value == nil {
			return new(string)
		}
		return value
	}
	return models.WorkspaceSettings{
		Name: selected(req.Name, &w.Name), Description: selected(req.Description, &w.Description),
		DefaultExecutorID:           selected(req.DefaultExecutorID, w.DefaultExecutorID),
		DefaultEnvironmentID:        selected(req.DefaultEnvironmentID, w.DefaultEnvironmentID),
		DefaultAgentProfileID:       selected(req.DefaultAgentProfileID, w.DefaultAgentProfileID),
		DefaultConfigAgentProfileID: selected(req.DefaultConfigAgentProfileID, w.DefaultConfigAgentProfileID),
	}
}

func changedWorkspaceSettings(before, after *models.Workspace, req *UpdateWorkspaceRequest) (models.WorkspaceSettings, models.WorkspaceSettings) {
	a, b := selectedWorkspaceSettings(before, req), selectedWorkspaceSettings(after, req)
	omitEqual := func(left, right **string) {
		if *left != nil && **left == **right {
			*left, *right = nil, nil
		}
	}
	omitEqual(&a.Name, &b.Name)
	omitEqual(&a.Description, &b.Description)
	omitEqual(&a.DefaultExecutorID, &b.DefaultExecutorID)
	omitEqual(&a.DefaultEnvironmentID, &b.DefaultEnvironmentID)
	omitEqual(&a.DefaultAgentProfileID, &b.DefaultAgentProfileID)
	omitEqual(&a.DefaultConfigAgentProfileID, &b.DefaultConfigAgentProfileID)
	return a, b
}

func (s *Service) profileReceiptName(ctx context.Context, id *string) string {
	if id == nil || *id == "" || s.agentProfiles == nil {
		return ""
	}
	profile, err := s.agentProfiles.GetAgentProfile(ctx, *id)
	if err != nil || profile == nil {
		return ""
	}
	return profile.Name
}

func (s *Service) workspaceDefaultsSnapshot(ctx context.Context, name string, fields models.WorkspaceSettings) workspaceDefaultsSnapshot {
	snapshot := workspaceDefaultsSnapshot{
		WorkspaceSettings: fields, WorkspaceName: name,
		DefaultAgentProfileName:       s.profileReceiptName(ctx, fields.DefaultAgentProfileID),
		DefaultConfigAgentProfileName: s.profileReceiptName(ctx, fields.DefaultConfigAgentProfileID),
	}
	if id := fields.DefaultExecutorID; id != nil && *id != "" && s.executors != nil {
		if executor, err := s.GetExecutor(ctx, *id); err == nil && executor != nil {
			snapshot.DefaultExecutorName = executor.Name
		}
	}
	if id := fields.DefaultEnvironmentID; id != nil && *id != "" && s.environments != nil {
		if env, err := s.GetEnvironment(ctx, *id); err == nil && env != nil {
			snapshot.DefaultEnvironmentName = env.Name
		}
	}
	return snapshot
}

// UndoWorkspaceDefaults restores the entire edit only if all touched settings still match.
func (s *Service) UndoWorkspaceDefaults(ctx context.Context, change *wfmodels.WorkspaceChange) error {
	var before, after workspaceDefaultsSnapshot
	if err := json.Unmarshal(change.Before, &before); err != nil {
		return err
	}
	if err := json.Unmarshal(change.After, &after); err != nil {
		return err
	}
	req := &UpdateWorkspaceRequest{
		Name: before.Name, Description: before.Description,
		DefaultAgentProfileID: before.DefaultAgentProfileID, DefaultConfigAgentProfileID: before.DefaultConfigAgentProfileID,
		DefaultExecutorID: before.DefaultExecutorID, DefaultEnvironmentID: before.DefaultEnvironmentID,
	}
	workspace, err := s.workspaces.GetWorkspace(ctx, change.ResourceID)
	if err != nil || before.WorkspaceSettings == (models.WorkspaceSettings{}) || !reflect.DeepEqual(selectedWorkspaceSettings(workspace, req), after.WorkspaceSettings) {
		return wfmodels.ErrChangeResourceChanged
	}
	req.ExpectedUpdatedAt = &workspace.UpdatedAt
	_, err = s.UpdateWorkspace(wfmodels.WithoutJournal(ctx), workspace.ID, req)
	if errors.Is(err, repoerrors.ErrTaskVersionConflict) {
		return wfmodels.ErrChangeResourceChanged
	}
	return err
}
