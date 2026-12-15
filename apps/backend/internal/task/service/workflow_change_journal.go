package service

import (
	"context"
	"encoding/json"
	"errors"
	"maps"

	"github.com/kandev/kandev/internal/task/models"
	wfmodels "github.com/kandev/kandev/internal/workflow/models"
)

// WorkflowChangeJournal records reversible task changes in the workspace
// change journal.
type WorkflowChangeJournal interface {
	RecordResourceChange(ctx context.Context, rc wfmodels.ResourceChange) *wfmodels.WorkspaceChange
}

// SetWorkflowChangeJournal wires the journal that records workflow changes.
func (s *Service) SetWorkflowChangeJournal(journal WorkflowChangeJournal) {
	s.workflowChangeJournal = journal
}

// taskWorkflowSnapshot is one side of a task.workflow change. Names are kept
// so the receipt renders without further reads.
type taskWorkflowSnapshot struct {
	TransitionID   int64             `json:"transition_id,omitempty"`
	TaskTitle      string            `json:"task_title"`
	WorkflowID     string            `json:"workflow_id"`
	WorkflowName   string            `json:"workflow_name"`
	WorkflowStepID string            `json:"workflow_step_id"`
	AgentOverrides map[string]string `json:"agent_overrides"`
}

// workflowChangeJournalSubject reads the task before a journaled workflow
// change, or returns nil when the move is not one.
func (s *Service) workflowChangeJournalSubject(ctx context.Context, id string, opts MoveTaskOptions) *models.Task {
	if opts.WorkflowChange == nil || s.workflowChangeJournal == nil || wfmodels.JournalDisabled(ctx) {
		return nil
	}
	task, err := s.tasks.GetTask(ctx, id)
	if err != nil {
		return nil
	}
	return task
}

// MoveTaskJournaled moves a task like MoveTaskWithOptions and journals a move to
// another workflow so it can be undone.
func (s *Service) MoveTaskJournaled(
	ctx context.Context,
	id string,
	workflowID string,
	workflowStepID string,
	position int,
	opts MoveTaskOptions,
) (*MoveTaskResult, error) {
	before := s.workflowChangeJournalSubject(ctx, id, opts)
	result, err := s.MoveTaskWithOptions(ctx, id, workflowID, workflowStepID, position, opts)
	if err == nil && before != nil && result != nil && !result.AlreadyApplied {
		s.journalWorkflowChange(ctx, before, opts.WorkflowChange.OriginSessionID, result.transitionID)
	}
	return result, err
}

func (s *Service) journalWorkflowChange(ctx context.Context, before *models.Task, originSessionID string, transitionID int64) {
	after, err := s.tasks.GetTask(ctx, before.ID)
	if err != nil || after.WorkflowID == before.WorkflowID {
		return
	}
	s.recordWorkflowChange(ctx, before, after, originSessionID, transitionID)
}

func (s *Service) recordWorkflowChange(ctx context.Context, before, after *models.Task, originSessionID string, transitionID int64) {
	snapshot := s.taskWorkflowSnapshot(ctx, after)
	snapshot.TransitionID = transitionID
	s.workflowChangeJournal.RecordResourceChange(ctx, wfmodels.ResourceChange{
		WorkspaceID: before.WorkspaceID,
		Kind:        wfmodels.ChangeKindTaskWorkflow,
		ContainerID: after.WorkflowID,
		ResourceID:  before.ID,
		SessionID:   s.workspaceSessionID(ctx, before.WorkspaceID, originSessionID),
		Before:      s.taskWorkflowSnapshot(ctx, before),
		After:       snapshot,
	})
}

// workspaceSessionID returns the session when it belongs to the workspace.
func (s *Service) workspaceSessionID(ctx context.Context, workspaceID, sessionID string) string {
	if sessionID == "" {
		return ""
	}
	session, err := s.sessions.GetTaskSession(ctx, sessionID)
	if err != nil || session == nil {
		return ""
	}
	owner, err := s.tasks.GetTask(ctx, session.TaskID)
	if err != nil || owner.WorkspaceID != workspaceID {
		return ""
	}
	return sessionID
}

func (s *Service) taskWorkflowSnapshot(ctx context.Context, task *models.Task) taskWorkflowSnapshot {
	snapshot := taskWorkflowSnapshot{
		TaskTitle: task.Title, WorkflowID: task.WorkflowID, WorkflowStepID: task.WorkflowStepID,
		AgentOverrides: agentOverrideChoices(task.WorkflowAgentOverrides, task.WorkflowID),
	}
	if workflow, err := s.workflows.GetWorkflow(ctx, task.WorkflowID); err == nil && workflow != nil {
		snapshot.WorkflowName = workflow.Name
	}
	return snapshot
}

// agentOverrideChoices turns stored per-step overrides back into the grouped
// source-to-replacement choice a workflow change request carries.
func agentOverrideChoices(overrides *models.WorkflowAgentOverrides, workflowID string) map[string]string {
	choices := map[string]string{}
	if overrides == nil || overrides.WorkflowID != workflowID {
		return choices
	}
	for _, binding := range overrides.Steps {
		choices[binding.SourceProfileID] = binding.ReplacementProfileID
	}
	return choices
}

// UndoWorkflowChange moves a task back to the workflow, step, and agent
// choices it had before a journaled workflow change. The task must still be
// in the workflow the change moved it to.
func (s *Service) UndoWorkflowChange(ctx context.Context, change *wfmodels.WorkspaceChange) error {
	var before, after taskWorkflowSnapshot
	if err := json.Unmarshal(change.Before, &before); err != nil {
		return err
	}
	if err := json.Unmarshal(change.After, &after); err != nil {
		return err
	}
	task, err := s.tasks.GetTask(ctx, change.ResourceID)
	if err != nil || task.WorkspaceID != change.WorkspaceID || task.WorkflowID != after.WorkflowID ||
		task.WorkflowStepID != after.WorkflowStepID || !maps.Equal(agentOverrideChoices(task.WorkflowAgentOverrides, task.WorkflowID), after.AgentOverrides) {
		return wfmodels.ErrChangeResourceChanged
	}
	if after.TransitionID > 0 {
		ctx = models.WithWorkflowStepTransitionGuard(ctx, task.ID, after.WorkflowStepID, after.TransitionID)
	}
	overrides := before.AgentOverrides
	if overrides == nil {
		overrides = map[string]string{}
	}
	// Undo is a user action from the receipt, so it moves like a board move.
	_, err = s.MoveTaskWithOptions(ctx, task.ID, before.WorkflowID, before.WorkflowStepID, 0, MoveTaskOptions{
		AllowActivePrimarySession: true,
		StepHistoryActor:          wfmodels.StepTransitionActorHuman,
		WorkflowChange: &models.WorkflowChangeRequest{
			ExpectedWorkflowID: task.WorkflowID, ExpectedStepID: task.WorkflowStepID,
			ExpectedUpdatedAt: task.UpdatedAt, AgentOverrides: overrides,
		},
	})
	if errors.Is(err, ErrWorkflowChangeConflict) {
		return wfmodels.ErrChangeResourceChanged
	}
	return err
}
