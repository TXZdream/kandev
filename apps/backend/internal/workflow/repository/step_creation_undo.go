package repository

import (
	"context"
	"slices"
	"time"

	"github.com/jmoiron/sqlx"

	"github.com/kandev/kandev/internal/workflow/models"
)

// UndoStepCreation removes only an unused step at the version checked by Undo.
// The workspace lock also covers task admission and edits to neighboring steps.
func (r *Repository) UndoStepCreation(ctx context.Context, step *models.WorkflowStep, previousStartID string) error {
	tx, err := r.db.BeginTxx(ctx, r.officeCompletionTxOptions())
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	if err := r.lockOfficeEligibilityScopes(ctx, tx.Tx, nil, []string{step.ID}, []string{step.WorkflowID}); err != nil {
		return err
	}
	if err := r.checkStepReferences(ctx, tx, step); err != nil {
		return err
	}
	result, err := tx.ExecContext(ctx, tx.Rebind(`DELETE FROM workflow_steps
 WHERE workflow_id = ? AND id = ? AND created_at = ? AND updated_at = ?
 AND NOT EXISTS (SELECT 1 FROM workflow_step_participants WHERE step_id = ?)`),
		step.WorkflowID, step.ID, step.CreatedAt, step.UpdatedAt, step.ID)
	if err != nil {
		return err
	}
	count, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if count != 1 {
		return models.ErrChangeResourceChanged
	}
	if previousStartID != "" {
		if err := restoreStartFlag(ctx, tx, step.WorkflowID, previousStartID, time.Now().UTC()); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (r *Repository) checkStepReferences(ctx context.Context, tx *sqlx.Tx, step *models.WorkflowStep) error {
	rows, err := tx.QueryContext(ctx, tx.Rebind(`SELECT `+stepSelectColumns+` FROM workflow_steps WHERE workflow_id = ? AND id <> ?`), step.WorkflowID, step.ID)
	if err != nil {
		return err
	}
	defer func() { _ = rows.Close() }()
	others, err := r.scanSteps(rows)
	if err != nil {
		return err
	}
	for _, other := range others {
		if other.PullFromStepID == step.ID || (other.SessionTarget != nil && other.SessionTarget.StepID == step.ID) ||
			slices.Contains(models.CollectStepEventReferences(other.Events).StepIDs, step.ID) {
			return models.ErrChangeResourceChanged
		}
	}
	present, err := r.officeTaskTablePresent(ctx, tx.Tx)
	if err != nil || !present {
		return err
	}
	var used bool
	err = tx.QueryRowContext(ctx, tx.Rebind(`SELECT EXISTS (SELECT 1 FROM tasks WHERE workflow_step_id = ? OR queued_for_step_id = ?)`), step.ID, step.ID).Scan(&used)
	if err != nil {
		return err
	}
	if used {
		return models.ErrChangeResourceChanged
	}
	return nil
}
