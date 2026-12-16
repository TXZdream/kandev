package repository

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/jmoiron/sqlx"

	"github.com/kandev/kandev/internal/workflow/models"
)

const changeInsertColumns = `id, workspace_id, actor_user_id, session_id, task_id, source, kind,
	container_id, resource_id, before_json, after_json, status, created_at, undone_at`

const changeColumns = changeInsertColumns + ", apply_effective"

// changeRow scans TEXT snapshot columns before exposing them as JSON.
type changeRow struct {
	models.WorkspaceChange
	BeforeText string `db:"before_json"`
	AfterText  string `db:"after_json"`
}

func (row *changeRow) change() *models.WorkspaceChange {
	change := row.WorkspaceChange
	change.Before = json.RawMessage(row.BeforeText)
	change.After = json.RawMessage(row.AfterText)
	return &change
}

func changesFromRows(rows []changeRow) []*models.WorkspaceChange {
	changes := make([]*models.WorkspaceChange, 0, len(rows))
	for i := range rows {
		changes = append(changes, rows[i].change())
	}
	return changes
}

// initChangeJournalSchema creates the workspace change journal. The table is
// kind-generic; the workflow store owns it because workflow steps are the
// first reversible resource.
func (r *Repository) initChangeJournalSchema() error {
	_, err := r.db.Exec(`
	CREATE TABLE IF NOT EXISTS workspace_changes (
		id TEXT PRIMARY KEY,
		workspace_id TEXT NOT NULL,
		actor_user_id TEXT NOT NULL DEFAULT '',
		session_id TEXT NOT NULL DEFAULT '',
		task_id TEXT NOT NULL DEFAULT '',
		source TEXT NOT NULL,
		kind TEXT NOT NULL,
		container_id TEXT NOT NULL,
		resource_id TEXT NOT NULL,
		before_json TEXT NOT NULL,
		after_json TEXT NOT NULL,
		status TEXT NOT NULL,
		created_at TIMESTAMP NOT NULL,
		undone_at TIMESTAMP
	);
	CREATE INDEX IF NOT EXISTS idx_workspace_changes_workspace ON workspace_changes(workspace_id, created_at);
	CREATE INDEX IF NOT EXISTS idx_workspace_changes_resource ON workspace_changes(resource_id, created_at);
	`)
	if err != nil {
		return fmt.Errorf("failed to create workspace_changes table: %w", err)
	}
	return r.migrate.Apply("workspace_changes.apply_effective",
		`ALTER TABLE workspace_changes ADD COLUMN apply_effective BOOLEAN NOT NULL DEFAULT FALSE`)
}

// MarkChangeEffective records a live acknowledgement only while the receipt is current.
func (r *Repository) MarkChangeEffective(ctx context.Context, workspaceID, id string) error {
	_, err := r.db.ExecContext(ctx, r.db.Rebind(`UPDATE workspace_changes SET apply_effective = TRUE
		WHERE workspace_id = ? AND id = ? AND status = 'applied' AND kind = ?`),
		workspaceID, id, models.ChangeKindStepUpdate)
	return err
}

// InsertChange appends an applied change to the journal.
func (r *Repository) InsertChange(ctx context.Context, change *models.WorkspaceChange) error {
	return insertChange(ctx, r.db, change)
}

// InsertChangeTx commits the receipt in the owning resource's transaction.
func (r *Repository) InsertChangeTx(ctx context.Context, tx *sqlx.Tx, change *models.WorkspaceChange) error {
	return insertChange(ctx, tx, change)
}

func insertChange(ctx context.Context, db sqlx.ExtContext, change *models.WorkspaceChange) error {
	change.Status = models.ChangeStatusApplied
	_, err := db.ExecContext(ctx, db.Rebind(`INSERT INTO workspace_changes (`+changeInsertColumns+`)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`),
		change.ID, change.WorkspaceID, change.ActorUserID, change.SessionID, change.TaskID, change.Source,
		change.Kind, change.ContainerID, change.ResourceID, string(change.Before), string(change.After),
		change.Status, change.CreatedAt)
	return err
}

// GetChange reads one change by ID.
func (r *Repository) GetChange(ctx context.Context, id string) (*models.WorkspaceChange, error) {
	var row changeRow
	err := r.ro.GetContext(ctx, &row, r.ro.Rebind(`SELECT `+changeColumns+` FROM workspace_changes WHERE id = ?`), id)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, models.ErrChangeNotFound
	}
	if err != nil {
		return nil, err
	}
	return row.change(), nil
}

// ListChanges returns a workspace's newest changes first.
func (r *Repository) ListChanges(ctx context.Context, workspaceID string, opts models.ChangeListOptions) ([]*models.WorkspaceChange, error) {
	var rows []changeRow
	err := r.ro.SelectContext(ctx, &rows, r.ro.Rebind(`SELECT `+changeColumns+` FROM workspace_changes
		WHERE workspace_id = ? AND (? = '' OR session_id = ?)
 ORDER BY created_at DESC, id DESC LIMIT ?`), workspaceID, opts.SessionID, opts.SessionID, opts.Limit)
	return changesFromRows(rows), err
}

// LatestChangeAfter returns the newest applied change to the same resource
// recorded after the given change, or nil when none exists.
func (r *Repository) LatestChangeAfter(ctx context.Context, resourceID, changeID string) (*models.WorkspaceChange, error) {
	var row changeRow
	err := r.ro.GetContext(ctx, &row, r.ro.Rebind(`SELECT `+changeColumns+` FROM workspace_changes later
		WHERE later.resource_id = ? AND later.status = 'applied' AND later.id <> ?
		AND EXISTS (SELECT 1 FROM workspace_changes ref WHERE ref.id = ?
			AND ref.workspace_id = later.workspace_id AND later.created_at >= ref.created_at)
		ORDER BY later.created_at DESC, later.id DESC LIMIT 1`), resourceID, changeID, changeID)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return row.change(), nil
}

// MarkChangeUndone transitions an applied change to undone. It reports false
// when the change was not in the applied state.
func (r *Repository) MarkChangeUndone(ctx context.Context, id string, at time.Time) (bool, error) {
	result, err := r.db.ExecContext(ctx, r.db.Rebind(`UPDATE workspace_changes SET status = 'undone', apply_effective = FALSE, undone_at = ?
		WHERE id = ? AND status = 'applied'`), at, id)
	if err != nil {
		return false, err
	}
	rows, err := result.RowsAffected()
	return rows == 1, err
}
