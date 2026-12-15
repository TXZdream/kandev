package sqlite

import (
	"context"

	"github.com/jmoiron/sqlx"

	"github.com/kandev/kandev/internal/task/contract"
	"github.com/kandev/kandev/internal/task/repository/repoerrors"
)

// A reviewed patch must match both the selected resource and its stored version.
func updateSettingRow(ctx context.Context, db sqlx.ExtContext, kind, id, query string, args ...any) (int64, error) {
	reviewed, ok := contract.ReviewedSettingFromContext(ctx)
	if ok {
		if reviewed.ID != id || reviewed.Kind != kind || reviewed.Version.IsZero() {
			return 0, repoerrors.ErrTaskVersionConflict
		}
		query += optimisticUpdatedAtPredicate
		args = append(args, reviewed.Version)
	}
	result, err := db.ExecContext(ctx, db.Rebind(query), args...)
	if err != nil {
		return 0, err
	}
	n, err := result.RowsAffected()
	if err == nil && n == 0 && ok {
		return 0, repoerrors.ErrTaskVersionConflict
	}
	return n, err
}
