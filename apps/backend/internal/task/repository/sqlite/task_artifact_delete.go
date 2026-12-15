package sqlite

import (
	"context"

	"github.com/kandev/kandev/internal/task/contract"
)

// Match both the reviewed version and task ownership in the delete statement.
func taskArtifactDeleteSQL(ctx context.Context, query, taskID string, plan bool) (string, []any) {
	args := []any{taskID}
	target, ok := contract.ReviewedTaskDeletionFromContext(ctx)
	if !ok {
		return query, args
	}
	query += ` AND task_id = ? AND id = ? AND updated_at = ?
  AND EXISTS (SELECT 1 FROM tasks WHERE id = ? AND workspace_id = ?)`
	args = append(args, target.TaskID, target.ID, target.UpdatedAt, target.TaskID, target.WorkspaceID)
	if target.WorkflowID != "" {
		query += ` AND EXISTS (SELECT 1 FROM tasks WHERE id = ? AND workflow_id = ?)`
		args = append(args, target.TaskID, target.WorkflowID)
	}
	if plan {
		query += ` AND write_version = ? AND comments_revision = ?`
		args = append(args, target.WriteVersion, target.CommentsRevision)
	}
	return query, args
}
