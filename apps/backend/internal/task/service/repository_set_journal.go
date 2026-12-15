package service

import (
	"context"
	"encoding/json"
	"errors"

	"github.com/kandev/kandev/internal/authz"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/task/contract"
	"github.com/kandev/kandev/internal/task/models"
	"github.com/kandev/kandev/internal/task/repository/repoerrors"
	wfmodels "github.com/kandev/kandev/internal/workflow/models"
)

type setMetadata struct {
	SetName     string  `json:"set_name"`
	Name        *string `json:"name,omitempty"`
	Description *string `json:"description,omitempty"`
}

func setVersion(ctx context.Context, set *models.RepositorySet) context.Context {
	return contract.WithReviewedSetting(ctx, contract.ReviewedSetting{Kind: contract.RepositorySetSetting, ID: set.ID, Version: set.UpdatedAt})
}

// Membership replacement can discard saved base branches and stays under the original confirmation.
func (s *Service) patchSetWithReceipt(ctx context.Context, prior, current *models.RepositorySet, patch *models.RepositorySetPatch) error {
	p, ok := mcpscope.PrincipalFromContext(ctx)
	if !ok || patch.Items != nil || wfmodels.JournalDisabled(ctx) || s.workflowChangeJournal == nil {
		return s.repositorySets.PatchRepositorySet(ctx, current.ID, patch)
	}
	if p.WorkspaceID != prior.WorkspaceID {
		return repoerrors.ErrRepositorySetNotFound
	}
	if err := s.AuthorizeWorkspaceScope(ctx, prior.WorkspaceID, authz.ScopeWorkspaceManage); err != nil {
		return err
	}
	before, after := setMetadata{SetName: prior.Name}, setMetadata{SetName: current.Name}
	before.Name, after.Name = changedValues(prior.Name, current.Name)
	before.Description, after.Description = changedValues(prior.Description, current.Description)
	if after.Name == nil && after.Description == nil {
		return nil
	}
	if err := s.repositorySets.PatchRepositorySet(setVersion(ctx, prior), prior.ID, patch); err != nil {
		return err
	}
	s.workflowChangeJournal.RecordResourceChange(ctx, wfmodels.ResourceChange{
		WorkspaceID: prior.WorkspaceID, ContainerID: prior.WorkspaceID, ResourceID: prior.ID, Kind: wfmodels.ChangeKindRepositorySet, Before: before, After: after,
	})
	return nil
}

func (s *Service) UndoRepositorySetMetadata(ctx context.Context, c *wfmodels.WorkspaceChange) error {
	var before, after setMetadata
	if json.Unmarshal(c.Before, &before) != nil || json.Unmarshal(c.After, &after) != nil || c.ContainerID != c.WorkspaceID {
		return wfmodels.ErrChangeNotFound
	}
	if err := s.AuthorizeWorkspaceScope(ctx, c.WorkspaceID, authz.ScopeWorkspaceManage); err != nil {
		return err
	}
	current, err := s.GetRepositorySet(ctx, c.ResourceID)
	if err != nil {
		return err
	}
	if current.WorkspaceID != c.WorkspaceID || !fieldMatches(after.Name, current.Name) || !fieldMatches(after.Description, current.Description) {
		return wfmodels.ErrChangeResourceChanged
	}
	_, err = s.UpdateRepositorySet(setVersion(wfmodels.WithoutJournal(ctx), current), current.ID, &UpdateRepositorySetRequest{Name: before.Name, Description: before.Description})
	if errors.Is(err, repoerrors.ErrTaskVersionConflict) || errors.Is(err, ErrRepositorySetNameConflict) {
		return wfmodels.ErrChangeResourceChanged
	}
	return err
}
