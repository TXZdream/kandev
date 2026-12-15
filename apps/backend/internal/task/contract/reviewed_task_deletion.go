package contract

import (
	"context"
	"time"
)

// ReviewedTaskDeletion binds an assistant confirmation to a saved plan or walkthrough.
type ReviewedTaskDeletion struct {
	WorkspaceID      string    `json:"workspace_id"`
	TaskID           string    `json:"task_id"`
	ID               string    `json:"id"`
	UpdatedAt        time.Time `json:"updated_at"`
	WriteVersion     string    `json:"write_version,omitempty"`
	CommentsRevision int64     `json:"comments_revision,omitempty"`
}
type reviewedTaskDeletionKey struct{}

func WithReviewedTaskDeletion(ctx context.Context, target ReviewedTaskDeletion) context.Context {
	return context.WithValue(ctx, reviewedTaskDeletionKey{}, target)
}
func ReviewedTaskDeletionFromContext(ctx context.Context) (ReviewedTaskDeletion, bool) {
	target, ok := ctx.Value(reviewedTaskDeletionKey{}).(ReviewedTaskDeletion)
	return target, ok
}
