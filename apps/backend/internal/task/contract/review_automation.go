package contract

import (
	"context"
	"crypto/sha256"
	"errors"
)

// ReviewAutomationSnapshot is private to confirmation and the provider transactions.
type ReviewAutomationSnapshot map[string]ReviewedProvider

type ReviewedProvider struct {
	TaskID     string
	PromptHash [32]byte
	Reviews    []ReviewedChange
}

type ReviewedChange struct {
	RepositoryID, ProjectPath, HeadSHA               string
	Number                                           int
	AutoFix, AutoMerge, OnReview, OnMerged, OnClosed bool
}

type reviewSnapshotKey struct{}

func WithReviewAutomation(ctx context.Context, snapshot ReviewAutomationSnapshot) context.Context {
	return context.WithValue(ctx, reviewSnapshotKey{}, snapshot)
}

var ErrReviewChanged = errors.New("review automation changed since confirmation was requested")

func ReviewedAutomation(ctx context.Context, provider, taskID string) (*ReviewedProvider, error) {
	snapshot, ok := ctx.Value(reviewSnapshotKey{}).(ReviewAutomationSnapshot)
	if !ok {
		return nil, nil
	}
	state, ok := snapshot[provider]
	if !ok || state.TaskID != taskID {
		return nil, ErrReviewChanged
	}
	return &state, nil
}

func ReviewPromptHash(text *string) [32]byte {
	if text == nil {
		return sha256.Sum256(nil)
	}
	return sha256.Sum256([]byte(*text))
}

func (p *ReviewedProvider) Find(repo, project string, number int) (ReviewedChange, error) {
	for _, r := range p.Reviews {
		if r.RepositoryID == repo && r.ProjectPath == project && r.Number == number {
			return r, nil
		}
	}
	return ReviewedChange{}, ErrReviewChanged
}
