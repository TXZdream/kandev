package sqlite

import (
	"context"
	"database/sql"
	"errors"

	"github.com/jmoiron/sqlx"
	"github.com/kandev/kandev/internal/task/contract"
	"github.com/kandev/kandev/internal/task/models"
)

const contentOwner = ` EXISTS (SELECT 1 FROM tasks WHERE id = ? AND workspace_id = ? AND workflow_id = ?)`
const contentMatch = ` WHERE id = ? AND updated_at = ? AND task_id = ? AND` + contentOwner

func contentArgs(v contract.TaskContentVersion, args ...any) []any {
	if v.ID != "" {
		args = append(args, v.ID, v.UpdatedAt, v.TaskID)
	}
	return append(args, v.TaskID, v.WorkspaceID, v.WorkflowID)
}

func contentResult(row *sql.Row, w *contract.ContentWrite, title, version string) error {
	saved := w.Expected
	if err := row.Scan(&saved.ID, &saved.UpdatedAt); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return contract.ErrContentChanged
		}
		return err
	}
	saved.WriteVersion = version
	w.Saved, w.Title = saved, title
	return nil
}

func writePlanContent(ctx context.Context, tx *sqlx.Tx, w *contract.ContentWrite, p *models.TaskPlan, version string) error {
	v := w.Expected
	if p.TaskID != v.TaskID {
		return contract.ErrContentChanged
	}
	query := `INSERT INTO task_plans (id,task_id,title,content,created_by,created_at,updated_at,write_version)
 SELECT ?,?,?,?,?,?,?,? WHERE` + contentOwner + ` ON CONFLICT(task_id) DO NOTHING`
	args := contentArgs(v, p.ID, p.TaskID, p.Title, p.Content, p.CreatedBy, p.CreatedAt, p.UpdatedAt, version)
	if v.ID != "" {
		query = `UPDATE task_plans SET title=?,content=?,created_by=?,updated_at=?,write_version=?` + contentMatch + ` AND write_version=? AND comments_revision=?`
		args = append(contentArgs(v, p.Title, p.Content, p.CreatedBy, p.UpdatedAt, version), v.WriteVersion, v.CommentsRevision)
	}
	return contentResult(tx.QueryRowContext(ctx, tx.Rebind(query+contentReturning), args...), w, p.Title, version)
}

const contentReturning = ` RETURNING id,updated_at`

func writeDocumentContent(ctx context.Context, tx *sqlx.Tx, w *contract.ContentWrite, d *models.TaskDocument) error {
	v := w.Expected
	if d.TaskID != v.TaskID {
		return contract.ErrContentChanged
	}
	query := `INSERT INTO task_documents (id,task_id,key,type,title,content,author_kind,author_name,created_at,updated_at)
 SELECT ?,?,?,?,?,?,?,?,?,? WHERE` + contentOwner + ` ON CONFLICT(task_id,key) DO NOTHING`
	args := contentArgs(v, d.ID, d.TaskID, d.Key, d.Type, d.Title, d.Content, d.AuthorKind, d.AuthorName, d.CreatedAt, d.UpdatedAt)
	if v.ID != "" {
		query = `UPDATE task_documents SET type=?,title=?,content=?,author_kind=?,author_name=?,updated_at=?` + contentMatch + ` AND key=?`
		args = append(contentArgs(v, d.Type, d.Title, d.Content, d.AuthorKind, d.AuthorName, d.UpdatedAt), d.Key)
	}
	return contentResult(tx.QueryRowContext(ctx, tx.Rebind(query+contentReturning), args...), w, d.Title, "")
}

func writeWalkthroughContent(ctx context.Context, db *sqlx.DB, w *contract.ContentWrite, wt *models.TaskWalkthrough, steps string) error {
	v := w.Expected
	if wt.TaskID != v.TaskID {
		return contract.ErrContentChanged
	}
	query := `INSERT INTO task_walkthroughs (id,task_id,title,steps,created_by,created_at,updated_at)
 SELECT ?,?,?,?,?,?,? WHERE` + contentOwner + ` ON CONFLICT(task_id) DO NOTHING`
	args := contentArgs(v, wt.ID, wt.TaskID, wt.Title, steps, wt.CreatedBy, wt.CreatedAt, wt.UpdatedAt)
	if v.ID != "" {
		query = `UPDATE task_walkthroughs SET title=?,steps=?,created_by=?,updated_at=?` + contentMatch
		args = contentArgs(v, wt.Title, steps, wt.CreatedBy, wt.UpdatedAt)
	}
	if err := contentResult(db.QueryRowContext(ctx, db.Rebind(query+contentReturning), args...), w, wt.Title, ""); err != nil {
		return err
	}
	wt.ID, wt.UpdatedAt = w.Saved.ID, w.Saved.UpdatedAt
	return nil
}
