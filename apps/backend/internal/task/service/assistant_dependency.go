package service

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/kandev/kandev/internal/authz"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/task/repository/repoerrors"
	wfmodels "github.com/kandev/kandev/internal/workflow/models"
)

type dependencySnapshot struct {
	TaskID           string `json:"task_id"`
	TaskTitle        string `json:"task_title"`
	PredecessorID    string `json:"predecessor_id"`
	PredecessorTitle string `json:"predecessor_title"`
	Present          bool   `json:"present"`
}

func (d dependencySnapshot) resourceID() string {
	return fmt.Sprintf("task.dependency:%d:%s:%s", len(d.TaskID), d.TaskID, d.PredecessorID)
}

// EditAssistantDependency handles explicit dependency tools. Initial blockers
// belong to task creation and use the normal creation sequence.
func (s *Service) EditAssistantDependency(ctx context.Context, taskID, predecessor string, add bool) error {
	p, ok := mcpscope.PrincipalFromContext(ctx)
	if !ok {
		if add {
			return s.AddDependency(ctx, taskID, predecessor)
		}
		return s.RemoveDependency(ctx, taskID, predecessor)
	}
	if err := validateDependencyIDs(taskID, []string{predecessor}); err != nil {
		return err
	}
	if taskID != p.CallerTaskID || p.WorkspaceID == "" {
		return repoerrors.ErrTaskNotFound
	}
	change, err := s.changeDependency(ctx, p.WorkspaceID, "", taskID, predecessor, add)
	if err == nil && change != nil && s.workflowChangeJournal != nil && !wfmodels.JournalDisabled(ctx) {
		s.workflowChangeJournal.RecordResourceChange(ctx, *change)
	}
	return err
}

// changeDependency uses the current versions of both endpoints to fence the
// write. The resource is the directed pair, so other blockers stay intact.
func (s *Service) changeDependency(ctx context.Context, workspace, workflow, taskID, predecessor string, add bool) (*wfmodels.ResourceChange, error) {
	if err := s.authorizeTaskScope(ctx, taskID, authz.ScopeTaskWrite); err != nil {
		return nil, err
	}
	if err := s.authorizeTaskID(ctx, predecessor); err != nil {
		return nil, err
	}
	task, err := s.tasks.GetTask(ctx, taskID)
	if err != nil {
		return nil, err
	}
	peer, err := s.tasks.GetTask(ctx, predecessor)
	if err != nil {
		return nil, err
	}
	if task == nil || peer == nil || task.WorkspaceID != workspace || peer.WorkspaceID != workspace {
		return nil, repoerrors.ErrTaskNotFound
	}
	if workflow != "" && task.WorkflowID != workflow {
		return nil, wfmodels.ErrChangeResourceChanged
	}
	apply := s.RemoveTaskRelationExact
	if add {
		apply = s.AddTaskRelationExact
	}
	already, err := apply(ctx, ExactTaskRelationRequest{
		WorkspaceID: workspace, TaskID: taskID, RelatedTaskID: predecessor,
		ExpectedTaskResourceVersion:    task.UpdatedAt.UTC().Format(time.RFC3339Nano),
		ExpectedRelatedResourceVersion: peer.UpdatedAt.UTC().Format(time.RFC3339Nano),
	})
	if err != nil || already {
		return nil, err
	}
	after := dependencySnapshot{TaskID: taskID, TaskTitle: task.Title, PredecessorID: predecessor, PredecessorTitle: peer.Title, Present: add}
	before := after
	before.Present = !add
	return &wfmodels.ResourceChange{WorkspaceID: workspace, ContainerID: task.WorkflowID, Kind: wfmodels.ChangeKindTaskDependency, ResourceID: after.resourceID(), Before: before, After: after}, nil
}

// UndoTaskDependency restores one directed edge only if the inverse is still valid.
func (s *Service) UndoTaskDependency(ctx context.Context, c *wfmodels.WorkspaceChange) error {
	var before, after dependencySnapshot
	if json.Unmarshal(c.Before, &before) != nil || json.Unmarshal(c.After, &after) != nil || before.Present == after.Present ||
		before.resourceID() != c.ResourceID || after.resourceID() != c.ResourceID || before.TaskID == "" || before.PredecessorID == "" || before.TaskID == before.PredecessorID {
		return wfmodels.ErrChangeNotFound
	}
	change, err := s.changeDependency(ctx, c.WorkspaceID, c.ContainerID, before.TaskID, before.PredecessorID, before.Present)
	var cycle *CycleError
	if errors.As(err, &cycle) || errors.Is(err, repoerrors.ErrTaskVersionConflict) || errors.Is(err, repoerrors.ErrTaskManagementClaimConflict) {
		return wfmodels.ErrChangeResourceChanged
	}
	if err != nil {
		return err
	}
	if change == nil {
		return wfmodels.ErrChangeResourceChanged
	}
	return nil
}
