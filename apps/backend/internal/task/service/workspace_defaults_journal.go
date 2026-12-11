package service

import (
	"context"
	"encoding/json"

	"github.com/kandev/kandev/internal/task/models"
	wfmodels "github.com/kandev/kandev/internal/workflow/models"
)

// workspaceDefaultsSnapshot is one side of a workspace.defaults change. Names
// are kept so the receipt renders without further reads.
type workspaceDefaultsSnapshot struct {
	WorkspaceName           string `json:"workspace_name"`
	DefaultAgentProfileID   string `json:"default_agent_profile_id"`
	DefaultAgentProfileName string `json:"default_agent_profile_name"`
}

// UpdateWorkspaceWithChange updates a workspace and returns the journaled
// change when its default agent changed.
func (s *Service) UpdateWorkspaceWithChange(
	ctx context.Context, id string, req *UpdateWorkspaceRequest,
) (*models.Workspace, *wfmodels.WorkspaceChange, error) {
	var before *models.Workspace
	if req.DefaultAgentProfileID != nil && s.workflowChangeJournal != nil && !wfmodels.JournalDisabled(ctx) {
		before, _ = s.workspaces.GetWorkspace(ctx, id)
	}
	after, err := s.UpdateWorkspace(ctx, id, req)
	if err != nil || before == nil || defaultAgentID(before) == defaultAgentID(after) {
		return after, nil, err
	}
	change := s.workflowChangeJournal.RecordResourceChange(ctx, wfmodels.ResourceChange{
		WorkspaceID: after.ID,
		Kind:        wfmodels.ChangeKindWorkspaceDefaults,
		ContainerID: after.ID,
		ResourceID:  after.ID,
		Before:      s.workspaceDefaultsSnapshot(ctx, before),
		After:       s.workspaceDefaultsSnapshot(ctx, after),
	})
	return after, change, nil
}

func defaultAgentID(workspace *models.Workspace) string {
	if workspace.DefaultAgentProfileID == nil {
		return ""
	}
	return *workspace.DefaultAgentProfileID
}

func (s *Service) workspaceDefaultsSnapshot(ctx context.Context, workspace *models.Workspace) workspaceDefaultsSnapshot {
	snapshot := workspaceDefaultsSnapshot{
		WorkspaceName: workspace.Name, DefaultAgentProfileID: defaultAgentID(workspace),
	}
	if snapshot.DefaultAgentProfileID != "" && s.agentProfiles != nil {
		if profile, err := s.agentProfiles.GetAgentProfile(ctx, snapshot.DefaultAgentProfileID); err == nil && profile != nil {
			snapshot.DefaultAgentProfileName = profile.Name
		}
	}
	return snapshot
}

// UndoWorkspaceDefaults restores the default agent a journaled change
// replaced. The workspace must still have the default the change set.
func (s *Service) UndoWorkspaceDefaults(ctx context.Context, change *wfmodels.WorkspaceChange) error {
	var before, after workspaceDefaultsSnapshot
	if err := json.Unmarshal(change.Before, &before); err != nil {
		return err
	}
	if err := json.Unmarshal(change.After, &after); err != nil {
		return err
	}
	workspace, err := s.workspaces.GetWorkspace(ctx, change.ResourceID)
	if err != nil || defaultAgentID(workspace) != after.DefaultAgentProfileID {
		return wfmodels.ErrChangeResourceChanged
	}
	restored := before.DefaultAgentProfileID
	_, err = s.UpdateWorkspace(wfmodels.WithoutJournal(ctx), workspace.ID, &UpdateWorkspaceRequest{
		DefaultAgentProfileID: &restored,
	})
	return err
}
