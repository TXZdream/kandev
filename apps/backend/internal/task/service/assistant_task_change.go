package service

import (
	"context"
	"encoding/json"
	"errors"

	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/task/models"
	"github.com/kandev/kandev/internal/task/repository/repoerrors"
	wfmodels "github.com/kandev/kandev/internal/workflow/models"
	v1 "github.com/kandev/kandev/pkg/api/v1"
)

type taskEditSnapshot struct {
	PriorPrompt   *models.LaunchPromptSnapshot `json:"prior_prompt,omitempty"`
	LaunchVersion string                       `json:"launch_version,omitempty"`
	TaskTitle     string                       `json:"task_title"`
	Title         *string                      `json:"title,omitempty"`
	Description   *string                      `json:"description,omitempty"`
	Priority      *string                      `json:"priority,omitempty"`
	State         *v1.TaskState                `json:"state,omitempty"`
}

func changedValues[T comparable](prior, current T) (*T, *T) {
	if prior == current {
		return nil, nil
	}
	return &prior, &current
}

func (s *Service) journalTaskUpdate(ctx context.Context, r *models.TaskFieldUpdateResult) {
	if s.workflowChangeJournal == nil || wfmodels.JournalDisabled(ctx) {
		return
	}
	task := r.Task
	before, after := taskEditSnapshot{TaskTitle: r.PriorTitle}, taskEditSnapshot{TaskTitle: task.Title}
	before.Title, after.Title = changedValues(r.PriorTitle, task.Title)
	before.Description, after.Description = changedValues(r.PriorDescription, task.Description)
	before.Priority, after.Priority = changedValues(r.PriorPriority, task.Priority)
	before.State, after.State = changedValues(r.PriorState, task.State)
	if r.LaunchVersion != "" {
		before.PriorPrompt = r.PriorPrompt
		after.LaunchVersion = r.LaunchVersion
	}
	if after.LaunchVersion == "" && after.Title == nil && after.Description == nil && after.Priority == nil && after.State == nil {
		return
	}
	s.workflowChangeJournal.RecordResourceChange(ctx, wfmodels.ResourceChange{
		WorkspaceID: task.WorkspaceID, Kind: wfmodels.ChangeKindTaskUpdate, ResourceID: task.ID, ContainerID: task.WorkflowID, Before: before, After: after,
	})
}

func fieldMatches[T comparable](expected *T, current T) bool {
	return expected == nil || *expected == current
}

func (e taskEditSnapshot) matches(task *models.Task) bool {
	return fieldMatches(e.Title, task.Title) && fieldMatches(e.Description, task.Description) && fieldMatches(e.Priority, task.Priority) && fieldMatches(e.State, task.State)
}

// UndoTaskUpdate restores only the fields changed by this edit. The version
// check protects the interval between comparing those fields and writing.
func (s *Service) UndoTaskUpdate(ctx context.Context, c *wfmodels.WorkspaceChange) error {
	var before, after taskEditSnapshot
	if err := json.Unmarshal(c.Before, &before); err != nil {
		return err
	}
	if err := json.Unmarshal(c.After, &after); err != nil {
		return err
	}
	task, err := s.GetTask(ctx, c.ResourceID)
	if err != nil {
		return err
	}
	if task.WorkspaceID != c.WorkspaceID || task.WorkflowID != c.ContainerID || !after.matches(task) {
		return wfmodels.ErrChangeResourceChanged
	}
	req := &UpdateTaskRequest{
		ExpectedWorkspaceID: c.WorkspaceID, ExpectedUpdatedAt: &task.UpdatedAt,
		Title: before.Title, Description: before.Description, Priority: before.Priority, State: before.State,
	}
	if after.LaunchVersion != "" {
		if before.PriorPrompt == nil {
			return wfmodels.ErrChangeNotFound
		}
		req.restoreLaunch = &models.LaunchPromptEdit{Restore: before.PriorPrompt, ExpectedVersion: after.LaunchVersion}
	}
	_, err = s.UpdateTaskAsHuman(ctx, task.ID, req)
	if errors.Is(err, repoerrors.ErrTaskVersionConflict) || errors.Is(err, ErrNoPendingDeferredLaunch) || errors.Is(err, ErrDeferredLaunchAlreadyStarted) {
		return wfmodels.ErrChangeResourceChanged
	}
	return err
}

type stageSnapshot struct {
	TransitionID int64  `json:"transition_id,omitempty"`
	TaskTitle    string `json:"task_title"`
	StepID       string `json:"step_id"`
	StepName     string `json:"step_name"`
}

func (s *Service) journalAssistantStage(ctx context.Context, r *MoveTaskResult, workflowID string, target *wfmodels.WorkflowStep, actor wfmodels.StepTransitionActor) {
	if s.workflowChangeJournal == nil || !r.Transitioned || r.AlreadyApplied || actor != wfmodels.StepTransitionActorAgent || wfmodels.JournalDisabled(ctx) {
		return
	}
	task := r.Task
	principal, ok := mcpscope.PrincipalFromContext(ctx)
	if !ok || principal.WorkspaceID != task.WorkspaceID || r.FromStepID == "" || target == nil {
		return
	}
	if workflowID != task.WorkflowID {
		before := *task
		before.WorkflowID, before.WorkflowStepID = workflowID, r.FromStepID
		s.recordWorkflowChange(ctx, &before, task, principal.CallerSessionID, task.WorkflowStepTransitionID)
		return
	}
	before := stageSnapshot{TaskTitle: task.Title, StepID: r.FromStepID}
	if step, err := s.GetWorkflowStep(ctx, r.FromStepID); err == nil && step != nil {
		before.StepName = step.Name
	}
	s.workflowChangeJournal.RecordResourceChange(ctx, wfmodels.ResourceChange{
		WorkspaceID: task.WorkspaceID, Kind: wfmodels.ChangeKindTaskStage, ResourceID: task.ID, ContainerID: workflowID,
		Before: before, After: stageSnapshot{TransitionID: task.WorkflowStepTransitionID, TaskTitle: task.Title, StepID: target.ID, StepName: target.Name},
	})
}

// UndoTaskStage uses the same conditional move as a human step transition.
func (s *Service) UndoTaskStage(ctx context.Context, c *wfmodels.WorkspaceChange) error {
	var before, after stageSnapshot
	if err := json.Unmarshal(c.Before, &before); err != nil {
		return err
	}
	if err := json.Unmarshal(c.After, &after); err != nil {
		return err
	}
	task, err := s.GetTask(ctx, c.ResourceID)
	if err != nil {
		return err
	}
	if task.WorkspaceID != c.WorkspaceID || task.WorkflowID != c.ContainerID || task.WorkflowStepID != after.StepID {
		return wfmodels.ErrChangeResourceChanged
	}
	if after.TransitionID > 0 {
		ctx = models.WithWorkflowStepTransitionGuard(ctx, task.ID, after.StepID, after.TransitionID)
	}
	_, err = s.MoveTaskWithOptions(ctx, c.ResourceID, c.ContainerID, before.StepID, 0, MoveTaskOptions{AllowActivePrimarySession: true, StepHistoryActor: wfmodels.StepTransitionActorHuman, ExpectedWorkflowID: &c.ContainerID, ExpectedStepID: after.StepID})
	if errors.Is(err, ErrStepApprovalChanged) || errors.Is(err, ErrWorkflowResolutionConflict) {
		return wfmodels.ErrChangeResourceChanged
	}
	return err
}

// RecordDeferredMove journals a committed arrival in the conversation that requested it.
func (s *Service) RecordDeferredMove(ctx context.Context, before *models.Task, target *wfmodels.WorkflowStep, senderID string, transitionID int64) {
	if s.workflowChangeJournal == nil || senderID == "" || transitionID <= 0 || before == nil || target == nil {
		return
	}
	sender, err := s.sessions.GetTaskSession(ctx, senderID)
	if err != nil || sender == nil {
		return
	}
	owner, err := s.tasks.GetTask(ctx, sender.TaskID)
	if err != nil || owner == nil || owner.WorkspaceID != before.WorkspaceID {
		return
	}
	ctx = mcpscope.WithPrincipal(ctx, mcpscope.Principal{WorkspaceID: owner.WorkspaceID, CallerTaskID: owner.ID, CallerSessionID: sender.ID})
	after := *before
	after.WorkflowID, after.WorkflowStepID, after.WorkflowStepTransitionID = target.WorkflowID, target.ID, transitionID
	result := &MoveTaskResult{Task: &after, FromStepID: before.WorkflowStepID, Transitioned: true}
	s.journalAssistantStage(ctx, result, before.WorkflowID, target, wfmodels.StepTransitionActorAgent)
}
