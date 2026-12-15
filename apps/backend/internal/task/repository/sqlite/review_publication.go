package sqlite

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"

	"github.com/jmoiron/sqlx"

	"github.com/kandev/kandev/internal/db/dialect"
	"github.com/kandev/kandev/internal/task/contract"
	"github.com/kandev/kandev/internal/task/models"
)

func (r *Repository) lockReviewTask(ctx context.Context, tx *sqlx.Tx, p *models.ReviewPublication) error {
	task, err := r.readLockedTaskForUpdate(ctx, tx.Tx, p.TaskID)
	if err != nil {
		return err
	}
	if task.WorkspaceID != p.WorkspaceID || task.WorkflowID != p.WorkflowID {
		return contract.ErrContentChanged
	}
	p.TaskTitle = task.Title
	return nil
}

// PublishReviewBatch commits the run, its findings and anchor replacements together.
func (r *Repository) PublishReviewBatch(ctx context.Context, p *models.ReviewPublication, run *models.TaskReviewRun, findings []*models.TaskReviewFinding, keys []models.ReviewFindingKey) error {
	tx, err := r.db.BeginTxx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	if err := r.lockReviewTask(ctx, tx, p); err != nil {
		return err
	}
	if run.TaskID != p.TaskID || run.ID == "" || run.Trigger != models.ReviewTriggerAgent {
		return contract.ErrContentChanged
	}
	if err := r.insertReviewRun(ctx, tx, run); err != nil {
		return err
	}
	if err := insertReviewFindings(ctx, tx, findings, false); err != nil {
		return err
	}
	p.RunID = run.ID
	p.Replaced, err = removePriorFindings(ctx, tx, p.TaskID, run.ID, keys)
	if err != nil {
		return err
	}
	p.Version, err = reviewVersion(ctx, tx, p.TaskID)
	if err != nil {
		return err
	}
	return tx.Commit()
}

func (r *Repository) UndoReviewBatch(ctx context.Context, p *models.ReviewPublication) error {
	tx, err := r.db.BeginTxx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	if err := r.lockReviewTask(ctx, tx, p); err != nil {
		return err
	}
	version, err := reviewVersion(ctx, tx, p.TaskID)
	if err != nil {
		return err
	}
	if version != p.Version {
		return contract.ErrContentChanged
	}
	for _, item := range p.Replaced {
		if item == nil || item.TaskID != p.TaskID || item.RunID == p.RunID {
			return contract.ErrContentChanged
		}
	}
	if _, err := tx.ExecContext(ctx, tx.Rebind(`DELETE FROM task_review_findings WHERE task_id=? AND run_id=?`), p.TaskID, p.RunID); err != nil {
		return err
	}
	result, err := tx.ExecContext(ctx, tx.Rebind(`DELETE FROM task_review_runs WHERE task_id=? AND id=? AND trigger=?`), p.TaskID, p.RunID, models.ReviewTriggerAgent)
	if err != nil {
		return err
	}
	if n, err := result.RowsAffected(); err != nil || n != 1 {
		return contract.ErrContentChanged
	}
	if err := insertReviewFindings(ctx, tx, p.Replaced, true); err != nil {
		return err
	}
	return tx.Commit()
}

// Use stored timestamps for both dialects. A later disposition or pass must
// block restoration even when it falls outside the visible run history.
func reviewVersion(ctx context.Context, tx *sqlx.Tx, taskID string) (string, error) {
	lock := ""
	if dialect.IsPostgres(tx.DriverName()) {
		lock = forUpdateClause
	}
	digest := sha256.New()
	encoder := json.NewEncoder(digest)
	runs, err := tx.QueryContext(ctx, tx.Rebind(`SELECT `+reviewRunColumns+` FROM task_review_runs WHERE task_id=? ORDER BY id`+lock), taskID)
	if err != nil {
		return "", err
	}
	defer func() { _ = runs.Close() }()
	for runs.Next() {
		run, err := scanReviewRun(runs)
		if err != nil {
			return "", err
		}
		if err := encoder.Encode(run); err != nil {
			return "", err
		}
	}
	if err := runs.Err(); err != nil {
		return "", err
	}
	rows, err := tx.QueryContext(ctx, tx.Rebind(`SELECT `+reviewFindingColumns+` FROM task_review_findings WHERE task_id=? ORDER BY id`+lock), taskID)
	if err != nil {
		return "", err
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		f, err := scanReviewFinding(rows)
		if err != nil {
			return "", err
		}
		if err := encoder.Encode(f); err != nil {
			return "", err
		}
	}
	if err := rows.Err(); err != nil {
		return "", err
	}
	return hex.EncodeToString(digest.Sum(nil)), nil
}
