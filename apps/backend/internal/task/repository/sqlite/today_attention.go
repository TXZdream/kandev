package sqlite

import (
	"context"
	"maps"

	"github.com/kandev/kandev/internal/task/models"
	v1 "github.com/kandev/kandev/pkg/api/v1"
)

type todayCandidate struct {
	TaskID    string       `db:"task_id"`
	State     v1.TaskState `db:"state"`
	SessionID string       `db:"session_id"`
}

// ListTodayAttentionTaskIDs reads only the tasks that can add a fallback row.
// Dedicated clarification rows remain subject to inbox visibility and snoozes.
func (r *Repository) ListTodayAttentionTaskIDs(ctx context.Context, workspaceID string) ([]string, error) {
	var rows []todayCandidate
	err := r.ro.SelectContext(ctx, &rows, r.ro.Rebind(`
		SELECT t.id AS task_id, t.state, COALESCE(s.id, '') AS session_id
		FROM tasks t
		LEFT JOIN task_sessions s ON s.task_id = t.id AND s.state IN (?, ?)
		WHERE t.workspace_id = ? AND t.archived_at IS NULL AND t.is_ephemeral = 0`+andNotAutomationOriginT+`
		  AND (t.state = ? OR s.id IS NOT NULL)
		ORDER BY t.id`), models.TaskSessionStateRunning, models.TaskSessionStateWaitingForInput, workspaceID, v1.TaskStateBlocked)
	if err != nil {
		return nil, err
	}
	sessionIDs := make([]string, 0, len(rows))
	for _, row := range rows {
		if row.SessionID != "" {
			sessionIDs = append(sessionIDs, row.SessionID)
		}
	}
	actions := make(map[string]models.TaskPendingAction)
	for _, batch := range chunkIDs(sessionIDs, sqliteMaxHostParams) {
		pending, err := r.GetPendingActionsBySessionIDs(ctx, batch)
		if err != nil {
			return nil, err
		}
		maps.Copy(actions, pending)
	}
	return todayAttentionIDs(rows, actions), nil
}

// Across a task's sessions permission takes priority over clarification.
func todayAttentionIDs(rows []todayCandidate, actions map[string]models.TaskPendingAction) []string {
	ids := make([]string, 0)
	for len(rows) > 0 {
		task := rows[0]
		var permission, clarification bool
		for len(rows) > 0 && rows[0].TaskID == task.TaskID {
			switch actions[rows[0].SessionID] {
			case models.TaskPendingActionPermission:
				permission = true
			case models.TaskPendingActionClarification:
				clarification = true
			}
			rows = rows[1:]
		}
		if permission || (task.State == v1.TaskStateBlocked && !clarification) {
			ids = append(ids, task.TaskID)
		}
	}
	return ids
}
