package github

import (
	"context"
	"database/sql"
	"errors"
	"strings"
	"time"

	"github.com/jmoiron/sqlx"
)

var ErrWorkspaceSettingsConflict = errors.New("GitHub workspace settings changed")

func checkSettingsCreation(result sql.Result, expected *time.Time) error {
	if expected == nil {
		return nil
	}
	n, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if expected.IsZero() != (n == 1) {
		return ErrWorkspaceSettingsConflict
	}
	return nil
}

func (p *workspaceSettingsPatch) write(ctx context.Context, tx *sqlx.Tx, workspace string, now time.Time, expected *time.Time) error {
	p.add("updated_at = ?", now)
	p.args = append(p.args, workspace)
	query := "UPDATE github_workspace_settings SET " + strings.Join(p.sets, ", ") + " WHERE workspace_id = ?"
	if expected != nil && !expected.IsZero() {
		query += " AND updated_at = ?"
		p.args = append(p.args, *expected)
	}
	result, err := tx.ExecContext(ctx, tx.Rebind(query), p.args...)
	if err != nil {
		return err
	}
	n, err := result.RowsAffected()
	if err == nil && n != 1 {
		return ErrWorkspaceSettingsConflict
	}
	return err
}
