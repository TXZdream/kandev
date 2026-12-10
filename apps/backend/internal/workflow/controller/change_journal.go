package controller

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"time"

	"github.com/google/uuid"

	"github.com/kandev/kandev/internal/auth/authn"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/workflow/models"
)

type undoContextKey struct{}

// withoutJournal marks mutations performed by an undo so they do not record
// new changes; the undone change carries the history.
func withoutJournal(ctx context.Context) context.Context {
	return context.WithValue(ctx, undoContextKey{}, true)
}

func journalDisabled(ctx context.Context) bool {
	disabled, _ := ctx.Value(undoContextKey{}).(bool)
	return disabled
}

// recordChange journals a committed reversible mutation and returns the
// change, or nil when the journal is disabled or the record failed.
func (c *Controller) recordChange(
	ctx context.Context, kind models.ChangeKind, workflowID, resourceID string, before, after any,
) *models.WorkspaceChange {
	if journalDisabled(ctx) {
		return nil
	}
	workflow, err := c.svc.GetWorkflow(ctx, workflowID)
	if err != nil || workflow == nil {
		return nil
	}
	beforeJSON, beforeErr := json.Marshal(before)
	afterJSON, afterErr := json.Marshal(after)
	if beforeErr != nil || afterErr != nil {
		return nil
	}
	change := &models.WorkspaceChange{
		ID: uuid.New().String(), WorkspaceID: workflow.WorkspaceID, Source: models.ChangeSourceUser,
		Kind: kind, ContainerID: workflowID, ResourceID: resourceID,
		Before: beforeJSON, After: afterJSON, CreatedAt: time.Now().UTC(),
	}
	if identity, ok := authn.IdentityFromContext(ctx); ok {
		change.ActorUserID = identity.UserID
	}
	if principal, ok := mcpscope.PrincipalFromContext(ctx); ok {
		change.Source = models.ChangeSourceAssistant
		change.SessionID, change.TaskID = principal.CallerSessionID, principal.CallerTaskID
	}
	if !c.svc.RecordChange(ctx, change) {
		return nil
	}
	return change
}

// recordStepChange journals a step mutation with the stored step as its after
// snapshot, so the snapshot carries the defaults the store fills on read.
func (c *Controller) recordStepChange(
	ctx context.Context, kind models.ChangeKind, step *models.WorkflowStep, before any,
) *models.WorkspaceChange {
	if journalDisabled(ctx) {
		return nil
	}
	stored, err := c.svc.GetStep(ctx, step.ID)
	if err != nil {
		return nil
	}
	return c.recordChange(ctx, kind, step.WorkflowID, step.ID, before, stored)
}

// ReorderStepsWithChange reorders a workflow's steps and returns the
// journaled change.
func (c *Controller) ReorderStepsWithChange(ctx context.Context, req ReorderStepsRequest) (*models.WorkspaceChange, error) {
	if err := c.svc.AuthorizeWorkflow(ctx, req.WorkflowID); err != nil {
		return nil, err
	}
	before, err := c.stepIDs(ctx, req.WorkflowID)
	if err != nil {
		return nil, err
	}
	if err := c.reorderSteps(ctx, req); err != nil {
		return nil, err
	}
	return c.recordChange(ctx, models.ChangeKindStepReorder, req.WorkflowID, req.WorkflowID, before, req.StepIDs), nil
}

// ListChanges returns a workspace's change history, newest first.
func (c *Controller) ListChanges(ctx context.Context, workspaceID string, limit int) ([]*models.WorkspaceChange, error) {
	return c.svc.ListChanges(ctx, workspaceID, limit)
}

// UndoChange applies the inverse of a journaled change when the resource has
// not changed since. A later change blocks the undo with ChangeConflictError.
func (c *Controller) UndoChange(ctx context.Context, workspaceID, changeID string) (*models.WorkspaceChange, error) {
	change, err := c.svc.GetChange(ctx, changeID)
	if err != nil {
		return nil, err
	}
	if change.WorkspaceID != workspaceID {
		return nil, models.ErrChangeNotFound
	}
	if change.Status != models.ChangeStatusApplied {
		return nil, models.ErrChangeNotUndoable
	}
	if err := c.svc.AuthorizeWorkflow(ctx, change.ContainerID); err != nil {
		return nil, err
	}
	if err := c.applyInverse(withoutJournal(ctx), change); err != nil {
		return nil, c.explainConflict(ctx, change, err)
	}
	return c.svc.MarkChangeUndone(ctx, change.ID)
}

// errResourceChanged reports that a resource no longer matches the change.
var errResourceChanged = errors.New("resource changed since the journaled change")

func (c *Controller) explainConflict(ctx context.Context, change *models.WorkspaceChange, err error) error {
	if !errors.Is(err, errResourceChanged) {
		return err
	}
	blocking, lookupErr := c.svc.LatestChangeAfter(ctx, change)
	if lookupErr != nil {
		return lookupErr
	}
	return &models.ChangeConflictError{Blocking: blocking}
}

func (c *Controller) applyInverse(ctx context.Context, change *models.WorkspaceChange) error {
	switch change.Kind {
	case models.ChangeKindStepCreate:
		return c.undoStepCreate(ctx, change)
	case models.ChangeKindStepUpdate:
		return c.undoStepUpdate(ctx, change)
	case models.ChangeKindStepReorder:
		return c.undoStepReorder(ctx, change)
	default:
		return fmt.Errorf("change kind %q has no inverse", change.Kind)
	}
}

// stepContent is a step's journaled content. Position belongs to reorder
// changes and timestamps change with any write, so neither takes part.
func stepContent(step models.WorkflowStep) (string, error) {
	step.Position, step.OrderRevision = 0, 0
	step.CreatedAt, step.UpdatedAt = time.Time{}, time.Time{}
	content, err := json.Marshal(step)
	return string(content), err
}

// unchangedStep returns the current step when its content still matches the
// change's after snapshot.
func (c *Controller) unchangedStep(ctx context.Context, change *models.WorkspaceChange) (*models.WorkflowStep, error) {
	var after models.WorkflowStep
	if err := json.Unmarshal(change.After, &after); err != nil {
		return nil, err
	}
	current, err := c.svc.GetStep(ctx, change.ResourceID)
	if err != nil {
		return nil, errResourceChanged
	}
	want, err := stepContent(after)
	if err != nil {
		return nil, err
	}
	got, err := stepContent(*current)
	if err != nil {
		return nil, err
	}
	if got != want {
		return nil, errResourceChanged
	}
	return current, nil
}

func (c *Controller) undoStepCreate(ctx context.Context, change *models.WorkspaceChange) error {
	if _, err := c.unchangedStep(ctx, change); err != nil {
		return err
	}
	return c.DeleteStep(ctx, change.ResourceID)
}

func (c *Controller) undoStepUpdate(ctx context.Context, change *models.WorkspaceChange) error {
	current, err := c.unchangedStep(ctx, change)
	if err != nil {
		return err
	}
	var restored models.WorkflowStep
	if err := json.Unmarshal(change.Before, &restored); err != nil {
		return err
	}
	if err := c.svc.EnsureWorkflowMutable(ctx, current.WorkflowID); err != nil {
		return err
	}
	if err := c.ValidateStepReferences(ctx, &restored); err != nil {
		return err
	}
	restored.Position = current.Position
	_, err = c.svc.UpdateStepWithStartStepIntent(ctx, &restored, &restored.IsStartStep)
	return err
}

func (c *Controller) undoStepReorder(ctx context.Context, change *models.WorkspaceChange) error {
	var before, after []string
	if err := json.Unmarshal(change.Before, &before); err != nil {
		return err
	}
	if err := json.Unmarshal(change.After, &after); err != nil {
		return err
	}
	current, err := c.stepIDs(ctx, change.ContainerID)
	if err != nil {
		return err
	}
	if !slices.Equal(current, after) {
		return errResourceChanged
	}
	return c.reorderSteps(ctx, ReorderStepsRequest{WorkflowID: change.ContainerID, StepIDs: before})
}

func (c *Controller) stepIDs(ctx context.Context, workflowID string) ([]string, error) {
	steps, err := c.svc.ListStepsByWorkflow(ctx, workflowID)
	if err != nil {
		return nil, err
	}
	ids := make([]string, 0, len(steps))
	for _, step := range steps {
		ids = append(ids, step.ID)
	}
	return ids, nil
}
