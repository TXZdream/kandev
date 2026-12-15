// Package watchguard binds approved issue and review watch edits to a provider row.
package watchguard

import (
	"context"
	"database/sql"
	"errors"
	"time"

	"github.com/jmoiron/sqlx"
)

type Version struct {
	Kind, WorkspaceID, ID string
	UpdatedAt             time.Time
}

type versionKey struct{}

func WithVersion(ctx context.Context, version Version) context.Context {
	return context.WithValue(ctx, versionKey{}, version)
}

var ErrWatchChanged = errors.New("watch changed since preview")

// Update preserves normal provider updates and adds a conditional predicate on confirmed calls.
func Update(ctx context.Context, db *sqlx.DB, kind string, query string, args ...any) (sql.Result, error) {
	expected, reviewed := ctx.Value(versionKey{}).(Version)
	if reviewed {
		if expected.Kind != kind || expected.ID == "" || expected.WorkspaceID == "" || expected.UpdatedAt.IsZero() {
			return nil, ErrWatchChanged
		}
		query += " AND id = ? AND workspace_id = ? AND updated_at = ?"
		args = append(args, expected.ID, expected.WorkspaceID, expected.UpdatedAt)
	}
	result, err := db.ExecContext(ctx, db.Rebind(query), args...)
	if err != nil || !reviewed {
		return result, err
	}
	n, err := result.RowsAffected()
	if err != nil {
		return nil, err
	}
	if n != 1 {
		return nil, ErrWatchChanged
	}
	return result, nil
}

// UpdateNamed uses the provider's named columns and the same confirmation predicate.
func UpdateNamed(ctx context.Context, db *sqlx.DB, kind, query string, row any) (sql.Result, error) {
	if ctx.Value(versionKey{}) == nil {
		return db.NamedExecContext(ctx, query, row)
	}
	bound, args, err := sqlx.Named(query, row)
	if err != nil {
		return nil, err
	}
	return Update(ctx, db, kind, bound, args...)
}
