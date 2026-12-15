package contract

import (
	"context"
	"errors"
	"time"
)

// TaskContentVersion identifies one saved plan, document or walkthrough.
type TaskContentVersion struct {
	WorkflowID       string    `json:"workflow_id,omitempty"`
	WorkspaceID      string    `json:"workspace_id"`
	TaskID           string    `json:"task_id"`
	ID               string    `json:"id"`
	UpdatedAt        time.Time `json:"updated_at"`
	WriteVersion     string    `json:"write_version,omitempty"`
	CommentsRevision int64     `json:"comments_revision,omitempty"`
}
type reviewedTaskDeletionKey struct{}

func WithReviewedTaskDeletion(ctx context.Context, target TaskContentVersion) context.Context {
	return context.WithValue(ctx, reviewedTaskDeletionKey{}, target)
}
func ReviewedTaskDeletionFromContext(ctx context.Context) (TaskContentVersion, bool) {
	target, ok := ctx.Value(reviewedTaskDeletionKey{}).(TaskContentVersion)
	return target, ok
}

var ErrContentChanged = errors.New("task content changed since it was read")

// ContentWrite carries the observed version and the exact version returned by
// the write. A later read could pick up a different author's edit.
type ContentWrite struct {
	Expected TaskContentVersion
	Saved    TaskContentVersion
	Title    string
}

type contentWriteKey struct{}

func WithContentWrite(ctx context.Context, write *ContentWrite) context.Context {
	return context.WithValue(ctx, contentWriteKey{}, write)
}

func ContentWriteFromContext(ctx context.Context) *ContentWrite {
	write, _ := ctx.Value(contentWriteKey{}).(*ContentWrite)
	return write
}
