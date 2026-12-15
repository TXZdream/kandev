package automation

import "context"

// ReviewedEdit binds an attended settings change to the reviewed parent and trigger.
type ReviewedEdit struct {
	WorkspaceID, AutomationID, TriggerID string
	ResourceRevision                     uint64
	TriggerRevision                      int64
}

type reviewedEditKey struct{}

func WithReviewedEdit(ctx context.Context, edit ReviewedEdit) context.Context {
	return context.WithValue(ctx, reviewedEditKey{}, edit)
}

func ReviewedEditFromContext(ctx context.Context) (ReviewedEdit, bool) {
	edit, ok := ctx.Value(reviewedEditKey{}).(ReviewedEdit)
	return edit, ok
}
