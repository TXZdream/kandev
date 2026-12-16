package controller

import (
	"context"
	"expvar"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/kandev/kandev/internal/workflow/models"
)

func journalController(t *testing.T) *Controller {
	t.Helper()
	ctrl, _, _, provider := setupSelectionController(t, "edited")
	_, err := provider.db.Exec(`UPDATE workflows SET workspace_id = 'ws' WHERE id = 'selection'`)
	require.NoError(t, err)
	return ctrl
}

func stepOrder(t *testing.T, ctrl *Controller) []string {
	t.Helper()
	steps, err := ctrl.svc.ListStepsByWorkflow(context.Background(), "selection")
	require.NoError(t, err)
	ids := make([]string, 0, len(steps))
	for _, step := range steps {
		ids = append(ids, step.ID)
	}
	return ids
}

// @covers AC-TASKS-COMMAND-CENTER-001.3, AC-TASKS-COMMAND-CENTER-001.4
func TestStepUpdateIsJournaledAndUndoneOnce(t *testing.T) {
	ctrl := journalController(t)
	ctx := context.Background()
	const prefix = "kind=workflow_step.update;source=user;outcome="
	applied := journalMetric(t, "workspace_change_total", prefix+"applied")
	reverted := journalMetric(t, "workspace_change_total", prefix+"undone")
	name := "QA review"
	resp, err := ctrl.UpdateStep(ctx, UpdateStepRequest{ID: "edited", Name: &name})
	require.NoError(t, err)
	require.NotNil(t, resp.Change)
	require.Equal(t, models.ChangeKindStepUpdate, resp.Change.Kind)
	require.Equal(t, "ws", resp.Change.WorkspaceID)
	require.Equal(t, models.ChangeSourceUser, resp.Change.Source)

	undone, err := ctrl.UndoChange(ctx, "ws", resp.Change.ID)
	require.NoError(t, err)
	require.Equal(t, models.ChangeStatusUndone, undone.Status)
	step, err := ctrl.svc.GetStep(ctx, "edited")
	require.NoError(t, err)
	require.Equal(t, "edited", step.Name)

	_, err = ctrl.UndoChange(ctx, "ws", resp.Change.ID)
	require.ErrorIs(t, err, models.ErrChangeNotUndoable)
	_, err = ctrl.UndoChange(ctx, "other-workspace", resp.Change.ID)
	require.ErrorIs(t, err, models.ErrChangeNotFound)
	require.Equal(t, applied+1, journalMetric(t, "workspace_change_total", prefix+"applied"))
	require.Equal(t, reverted+1, journalMetric(t, "workspace_change_total", prefix+"undone"))
}

// @covers AC-TASKS-COMMAND-CENTER-001.5
func TestStepUndoRefusesToOverwriteLaterChange(t *testing.T) {
	ctrl := journalController(t)
	ctx := context.Background()
	const conflictLabel = "kind=workflow_step.update;source=user;outcome=undo_conflict"
	before := journalMetric(t, "workspace_change_total", conflictLabel)
	first, second := "First", "Second"
	earlier, err := ctrl.UpdateStep(ctx, UpdateStepRequest{ID: "edited", Name: &first})
	require.NoError(t, err)
	later, err := ctrl.UpdateStep(ctx, UpdateStepRequest{ID: "edited", Name: &second})
	require.NoError(t, err)

	_, err = ctrl.UndoChange(ctx, "ws", earlier.Change.ID)
	var conflict *models.ChangeConflictError
	require.ErrorAs(t, err, &conflict)
	require.NotNil(t, conflict.Blocking)
	require.Equal(t, before+1, journalMetric(t, "workspace_change_total", conflictLabel))
	require.Equal(t, later.Change.ID, conflict.Blocking.ID)
	step, err := ctrl.svc.GetStep(ctx, "edited")
	require.NoError(t, err)
	require.Equal(t, "Second", step.Name)

	_, err = ctrl.UndoChange(ctx, "ws", later.Change.ID)
	require.NoError(t, err)
	_, err = ctrl.UndoChange(ctx, "ws", earlier.Change.ID)
	require.NoError(t, err)
	step, err = ctrl.svc.GetStep(ctx, "edited")
	require.NoError(t, err)
	require.Equal(t, "edited", step.Name)
}

// @covers AC-TASKS-COMMAND-CENTER-001.3, AC-TASKS-COMMAND-CENTER-001.4
func TestStepCreateAndReorderUndo(t *testing.T) {
	ctrl := journalController(t)
	ctx := context.Background()
	promote := true
	created, err := ctrl.CreateStep(ctx, CreateStepRequest{WorkflowID: "selection", Name: "QA review", Position: 2, IsStartStep: &promote})
	require.NoError(t, err)
	require.Equal(t, models.ChangeKindStepCreate, created.Change.Kind)
	require.Equal(t, []string{"edited", "other", created.Step.ID}, stepOrder(t, ctrl))

	reordered, err := ctrl.ReorderStepsWithChange(ctx, ReorderStepsRequest{WorkflowID: "selection", StepIDs: []string{created.Step.ID, "edited", "other"}})
	require.NoError(t, err)
	require.Equal(t, models.ChangeKindStepReorder, reordered.Kind)
	_, err = ctrl.UndoChange(ctx, "ws", reordered.ID)
	require.NoError(t, err)
	require.Equal(t, []string{"edited", "other", created.Step.ID}, stepOrder(t, ctrl))

	_, err = ctrl.UndoChange(ctx, "ws", created.Change.ID)
	require.NoError(t, err)
	require.Equal(t, []string{"edited", "other"}, stepOrder(t, ctrl))

	original, err := ctrl.svc.GetStep(ctx, "edited")
	require.NoError(t, err)
	require.True(t, original.IsStartStep)
	history, err := ctrl.ListChanges(ctx, "ws", models.ChangeListOptions{})
	require.NoError(t, err)
	require.Len(t, history, 2)
	require.Equal(t, reordered.ID, history[0].ID)
	for _, change := range history {
		require.Equal(t, models.ChangeStatusUndone, change.Status)
	}
}

// @covers AC-TASKS-COMMAND-CENTER-001.5
func TestDependencyUndoRejectsRecreatedPair(t *testing.T) {
	ctrl := journalController(t)
	ctx := context.Background()
	writes := 0
	ctrl.svc.RegisterChangeInverse(models.ChangeKindTaskDependency, func(context.Context, *models.WorkspaceChange) error {
		writes++
		return nil
	})
	record := func(present bool) *models.WorkspaceChange {
		change := ctrl.svc.RecordResourceChange(ctx, models.ResourceChange{
			WorkspaceID: "ws", ContainerID: "selection", ResourceID: "task.dependency:1:a:b", Kind: models.ChangeKindTaskDependency,
			Before: map[string]bool{"present": !present}, After: map[string]bool{"present": present},
		})
		require.NotNil(t, change)
		return change
	}
	first := record(true)
	removed := record(false)
	recreated := record(true)
	_, err := ctrl.UndoChange(ctx, "ws", first.ID)
	var conflict *models.ChangeConflictError
	require.ErrorAs(t, err, &conflict)
	require.NotNil(t, conflict.Blocking)
	require.Equal(t, recreated.ID, conflict.Blocking.ID)
	require.Zero(t, writes)
	for _, change := range []*models.WorkspaceChange{recreated, removed, first} {
		_, err = ctrl.UndoChange(ctx, "ws", change.ID)
		require.NoError(t, err)
	}
	require.Equal(t, 3, writes)
}

func TestUndoClearedStartDoesNotDisplaceNewSelection(t *testing.T) {
	ctrl := journalController(t)
	ctx := t.Context()
	clear, selectOther := false, true
	change, err := ctrl.UpdateStep(ctx, UpdateStepRequest{ID: "edited", IsStartStep: &clear})
	require.NoError(t, err)
	_, err = ctrl.UpdateStep(ctx, UpdateStepRequest{ID: "other", IsStartStep: &selectOther})
	require.NoError(t, err)
	_, err = ctrl.UndoChange(ctx, "ws", change.Change.ID)
	var conflict *models.ChangeConflictError
	require.ErrorAs(t, err, &conflict)
	start, err := ctrl.svc.ResolveStartStep(ctx, "selection")
	require.NoError(t, err)
	require.Equal(t, "other", start.ID)
}

func TestUndoCreatedStepPreservesLaterReferences(t *testing.T) {
	for _, kind := range []string{"pull", "transition", "session"} {
		t.Run(kind, func(t *testing.T) {
			ctrl := journalController(t)
			ctx := t.Context()
			profile := "reviewer"
			created, err := ctrl.CreateStep(ctx, CreateStepRequest{WorkflowID: "selection", Name: "QA", Position: 2, AgentProfileID: &profile})
			require.NoError(t, err)
			patch := UpdateStepRequest{ID: "other"}
			switch kind {
			case "session":
				dependent, err := ctrl.CreateStep(ctx, CreateStepRequest{WorkflowID: "selection", Name: "Resume", Position: 3})
				require.NoError(t, err)
				patch.ID = dependent.Step.ID
				patch.SessionTarget = SessionTargetPatch{Set: true, Target: &models.WorkflowSessionTarget{Kind: models.WorkflowSessionTargetStep, StepID: created.Step.ID}}
			case "pull":
				patch.PullFromStepID = &created.Step.ID
			default:
				patch.Events = &models.StepEvents{OnTurnComplete: []models.OnTurnCompleteAction{{Type: models.OnTurnCompleteMoveToStep, Config: map[string]any{"step_id": created.Step.ID}}}}
			}
			updated, err := ctrl.UpdateStep(ctx, patch)
			require.NoError(t, err)
			_, err = ctrl.UndoChange(ctx, "ws", created.Change.ID)
			var conflict *models.ChangeConflictError
			require.ErrorAs(t, err, &conflict)
			current, err := ctrl.svc.GetStep(ctx, patch.ID)
			require.NoError(t, err)
			require.Equal(t, updated.Step.SessionTarget, current.SessionTarget)
			require.Equal(t, updated.Step.Events, current.Events)
			require.Equal(t, updated.Step.PullFromStepID, current.PullFromStepID)
			require.Contains(t, stepOrder(t, ctrl), created.Step.ID)
		})
	}
}

func journalMetric(t *testing.T, name, key string) int64 {
	t.Helper()
	counter, ok := expvar.Get(name).(*expvar.Map)
	require.True(t, ok, name)
	if value := counter.Get(key); value != nil {
		return value.(*expvar.Int).Value()
	}
	return 0
}
