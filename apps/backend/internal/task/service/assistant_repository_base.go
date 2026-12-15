package service

import (
	"context"
	"encoding/json"
	"errors"

	"github.com/kandev/kandev/internal/authz"
	"github.com/kandev/kandev/internal/common/securityutil"
	"github.com/kandev/kandev/internal/task/models"
	"github.com/kandev/kandev/internal/task/repository/repoerrors"
	wfmodels "github.com/kandev/kandev/internal/workflow/models"
)

type repositoryBaseReceipt struct {
	models.TaskRepositoryBase
	RepositoryName string `json:"repository_name"`
}

func (s *Service) editAssistantBase(ctx context.Context, workspaceID string, row *models.TaskRepository, branch string) (*models.TaskRepository, error) {
	task, err := s.tasks.GetTask(ctx, row.TaskID)
	if err != nil || task.WorkspaceID != workspaceID {
		return nil, ErrTaskRepositoryNotFound
	}
	before, err := row.ComparisonBase()
	if err != nil {
		return nil, err
	}
	if before.Branch != "" && !securityutil.IsValidBaseBranchRef(before.Branch) {
		return nil, errors.New("current repository base cannot be restored")
	}
	after := before.WithManualBranch(branch)
	if before.Equal(after) {
		return row, nil
	}
	repo, err := s.repoEntities.GetRepository(ctx, row.RepositoryID)
	if err != nil || repo.WorkspaceID != workspaceID {
		return nil, ErrTaskRepositoryNotFound
	}
	updated, err := s.swapRepositoryBase(ctx, row.ID, before, after)
	if err != nil {
		return nil, err
	}
	s.workflowChangeJournal.RecordResourceChange(ctx, wfmodels.ResourceChange{
		WorkspaceID: workspaceID, ContainerID: task.WorkflowID, ResourceID: row.ID, Kind: wfmodels.ChangeKindRepositoryBase,
		Before: repositoryBaseReceipt{before, repo.Name}, After: repositoryBaseReceipt{after, repo.Name},
	})
	return updated, nil
}

func (s *Service) swapRepositoryBase(ctx context.Context, id string, before, after models.TaskRepositoryBase) (*models.TaskRepository, error) {
	updated, err := s.taskRepos.SwapTaskRepositoryBase(ctx, id, before, after)
	if err != nil {
		return nil, err
	}
	if before.Branch != after.Branch || before.Target != nil || after.Target != nil {
		s.applyBaseBranchSideEffects(context.WithoutCancel(ctx), after.TaskID, after.RepositoryID, after.Branch)
	}
	return updated, nil
}

// UndoRepositoryBase restores the exact attachment and its comparison source.
func (s *Service) UndoRepositoryBase(ctx context.Context, c *wfmodels.WorkspaceChange) error {
	var before, after models.TaskRepositoryBase
	if json.Unmarshal(c.Before, &before) != nil || json.Unmarshal(c.After, &after) != nil || after.TaskID == "" || after.TaskID != before.TaskID {
		return wfmodels.ErrChangeNotFound
	}
	if err := s.authorizeTaskScope(ctx, after.TaskID, authz.ScopeRepositoryManage); err != nil {
		return err
	}
	task, err := s.tasks.GetTask(ctx, after.TaskID)
	if err != nil || task.WorkspaceID != c.WorkspaceID || task.WorkflowID != c.ContainerID {
		return wfmodels.ErrChangeResourceChanged
	}
	_, err = s.swapRepositoryBase(ctx, c.ResourceID, after, before)
	if errors.Is(err, repoerrors.ErrTaskVersionConflict) {
		return wfmodels.ErrChangeResourceChanged
	}
	return err
}
