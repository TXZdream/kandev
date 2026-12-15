package github

import (
	"context"
	"database/sql"
	"errors"

	"github.com/jmoiron/sqlx"

	"github.com/kandev/kandev/internal/db/dialect"
	"github.com/kandev/kandev/internal/task/contract"
)

// Lock the linked head and switches until the approved update commits.
func checkReviewedPR(ctx context.Context, tx *sqlx.Tx, taskID, repo string, number int) error {
	state, err := contract.ReviewedAutomation(ctx, "github", taskID)
	if err != nil || state == nil {
		return err
	}
	expected, err := state.Find(repo, "", number)
	if err != nil {
		return err
	}
	lock := ""
	if dialect.IsPostgres(tx.DriverName()) {
		lock = " FOR UPDATE"
	}
	var head string
	if err = tx.GetContext(ctx, &head, tx.Rebind(`SELECT head_sha FROM github_task_prs WHERE task_id = ? AND repository_id = ? AND pr_number = ? AND detached_at IS NULL`+lock), taskID, repo, number); err != nil {
		return err
	}
	if head != expected.HeadSHA {
		return contract.ErrReviewChanged
	}
	var matched int
	err = tx.GetContext(ctx, &matched, tx.Rebind(`SELECT 1 FROM github_task_pr_automation_options
 WHERE task_id = ? AND repository_id = ? AND pr_number = ?
 AND auto_fix_enabled = ? AND auto_merge_enabled = ? AND prompt_on_review_requested = ?
 AND prompt_on_merged = ? AND prompt_on_closed = ?`+lock), taskID, repo, number, expected.AutoFix, expected.AutoMerge, expected.OnReview, expected.OnMerged, expected.OnClosed)
	if errors.Is(err, sql.ErrNoRows) {
		return contract.ErrReviewChanged
	}
	return err
}
