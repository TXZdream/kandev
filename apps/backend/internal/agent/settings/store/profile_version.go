package store

import (
	"context"
	"time"
)

type profileVersionKey struct{}

// WithProfileVersion restricts a read-modify-write to the observed profile.
func WithProfileVersion(ctx context.Context, observed time.Time) context.Context {
	return context.WithValue(ctx, profileVersionKey{}, observed)
}

func profileVersion(ctx context.Context) (time.Time, bool) {
	version, ok := ctx.Value(profileVersionKey{}).(time.Time)
	return version, ok
}
