package repository

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/kandev/kandev/internal/workflow/models"
)

const holdColumns = `id, workspace_id, session_id, task_id, surface, action, payload_json, summary,
	affected_json, status, error, resolved_by, created_at, resolved_at`

// holdRow scans TEXT JSON columns before exposing them as typed fields.
type holdRow struct {
	models.AssistantHold
	PayloadText  string `db:"payload_json"`
	AffectedText string `db:"affected_json"`
}

func (row *holdRow) hold() *models.AssistantHold {
	hold := row.AssistantHold
	hold.Payload = json.RawMessage(row.PayloadText)
	hold.Affected = []models.HoldObject{}
	_ = json.Unmarshal([]byte(row.AffectedText), &hold.Affected)
	return &hold
}

// initAssistantHoldSchema creates the hold table. It lives beside the change
// journal because both feed the workspace change history.
func (r *Repository) initAssistantHoldSchema() error {
	_, err := r.db.Exec(`
	CREATE TABLE IF NOT EXISTS assistant_holds (
		id TEXT PRIMARY KEY,
		workspace_id TEXT NOT NULL,
		session_id TEXT NOT NULL,
		task_id TEXT NOT NULL,
		surface TEXT NOT NULL,
		action TEXT NOT NULL,
		payload_json TEXT NOT NULL,
		summary TEXT NOT NULL,
		affected_json TEXT NOT NULL,
		status TEXT NOT NULL,
		error TEXT NOT NULL DEFAULT '',
		resolved_by TEXT NOT NULL DEFAULT '',
		created_at TIMESTAMP NOT NULL,
		resolved_at TIMESTAMP
	);
	CREATE INDEX IF NOT EXISTS idx_assistant_holds_workspace ON assistant_holds(workspace_id, status, created_at);
	`)
	if err != nil {
		return fmt.Errorf("failed to create assistant_holds table: %w", err)
	}
	return nil
}

// InsertHold stores a new held action.
func (r *Repository) InsertHold(ctx context.Context, hold *models.AssistantHold) error {
	affected, err := json.Marshal(hold.Affected)
	if err != nil {
		return err
	}
	hold.Status = models.HoldStatusHeld
	_, err = r.db.ExecContext(ctx, r.db.Rebind(`INSERT INTO assistant_holds (`+holdColumns+`)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', '', ?, NULL)`),
		hold.ID, hold.WorkspaceID, hold.SessionID, hold.TaskID, hold.Surface, hold.Action,
		string(hold.Payload), hold.Summary, string(affected), hold.Status, hold.CreatedAt)
	return err
}

// GetHold reads one hold by ID.
func (r *Repository) GetHold(ctx context.Context, id string) (*models.AssistantHold, error) {
	var row holdRow
	err := r.ro.GetContext(ctx, &row, r.ro.Rebind(`SELECT `+holdColumns+` FROM assistant_holds WHERE id = ?`), id)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, models.ErrHoldNotFound
	}
	if err != nil {
		return nil, err
	}
	return row.hold(), nil
}

// ListHolds returns a workspace's holds, newest first. An empty status lists
// every status.
func (r *Repository) ListHolds(ctx context.Context, workspaceID string, status models.HoldStatus, limit int) ([]*models.AssistantHold, error) {
	var rows []holdRow
	err := r.ro.SelectContext(ctx, &rows, r.ro.Rebind(`SELECT `+holdColumns+` FROM assistant_holds
		WHERE workspace_id = ? AND (? = '' OR status = ?) ORDER BY created_at DESC, id DESC LIMIT ?`),
		workspaceID, string(status), string(status), limit)
	holds := make([]*models.AssistantHold, 0, len(rows))
	for i := range rows {
		holds = append(holds, rows[i].hold())
	}
	return holds, err
}

// TransitionHold moves a hold from one status to another. It reports false
// when the hold was not in the expected status, which makes each transition
// happen at most once.
func (r *Repository) TransitionHold(ctx context.Context, id string, from, to models.HoldStatus, resolvedBy, errText string, at time.Time) (bool, error) {
	result, err := r.db.ExecContext(ctx, r.db.Rebind(`UPDATE assistant_holds
		SET status = ?, resolved_by = CASE WHEN ? = '' THEN resolved_by ELSE ? END, error = ?, resolved_at = ?,
		    payload_json = CASE WHEN ? = 'executing' THEN payload_json ELSE '{}' END
		WHERE id = ? AND status = ?`),
		to, resolvedBy, resolvedBy, errText, at, to, id, from)
	if err != nil {
		return false, err
	}
	rows, err := result.RowsAffected()
	return rows == 1, err
}
