package contract

import (
	"context"
	"time"
)

const (
	RepositoryScriptSetting = "repository_script"
	RepositorySetSetting    = "repository_set"
	EnvironmentSetting      = "environment"
)

// ReviewedSetting is supplied only by the server when replaying a confirmation.
type ReviewedSetting struct {
	Kind    string
	ID      string
	Version time.Time
}
type reviewedSettingKey struct{}

func WithReviewedSetting(ctx context.Context, setting ReviewedSetting) context.Context {
	return context.WithValue(ctx, reviewedSettingKey{}, setting)
}

func ReviewedSettingFromContext(ctx context.Context) (ReviewedSetting, bool) {
	setting, ok := ctx.Value(reviewedSettingKey{}).(ReviewedSetting)
	return setting, ok
}
