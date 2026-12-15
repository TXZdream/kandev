package gitlab

import (
	"context"
	"database/sql"
	"errors"

	"github.com/jmoiron/sqlx"

	"github.com/kandev/kandev/internal/db/dialect"
	"github.com/kandev/kandev/internal/task/contract"
)

// Lock the linked head and switches until the approved update commits.
func checkReviewedMR(ctx context.Context, tx *sqlx.Tx, taskID string, id MRIdentity) error {
	state, err := contract.ReviewedAutomation(ctx, "gitlab", taskID)
	if err != nil || state == nil {
		return err
	}
	expected, err := state.Find(id.RepositoryID, id.ProjectPath, id.MRIID)
	if err != nil {
		return err
	}
	lock := ""
	if dialect.IsPostgres(tx.DriverName()) {
		lock = " FOR UPDATE"
	}
	var head string
	if err = tx.GetContext(ctx, &head, tx.Rebind(`SELECT head_sha FROM gitlab_task_mrs WHERE task_id = ? AND repository_id = ? AND project_path = ? AND mr_iid = ?`+lock), taskID, id.RepositoryID, id.ProjectPath, id.MRIID); err != nil {
		return err
	}
	if head != expected.HeadSHA {
		return contract.ErrReviewChanged
	}
	var matched int
	err = tx.GetContext(ctx, &matched, tx.Rebind(`SELECT 1 FROM gitlab_task_mr_automation_options
 WHERE task_id = ? AND repository_id = ? AND project_path = ? AND mr_iid = ?
 AND auto_fix_enabled = ? AND auto_merge_enabled = ? AND prompt_on_review_requested = ?
 AND prompt_on_merged = ? AND prompt_on_closed = ?`+lock), taskID, id.RepositoryID, id.ProjectPath, id.MRIID, expected.AutoFix, expected.AutoMerge, expected.OnReview, expected.OnMerged, expected.OnClosed)
	if errors.Is(err, sql.ErrNoRows) {
		return contract.ErrReviewChanged
	}
	return err
}
