package sqlite

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestExecutorVersionRejectsStaleConfirmation(t *testing.T) {
	repo := newRepoForEntityTests(t)
	ctx := context.Background()
	const id = "executor-version"
	seedExecutorForProfiles(t, repo, id)
	ex, err := repo.GetExecutor(ctx, id)
	require.NoError(t, err)
	observed := ex.UpdatedAt
	ex.Name = "Updated"
	require.NoError(t, repo.UpdateExecutorIfUnmodified(ctx, ex, observed))
	ex.Name = "Stale"
	require.Error(t, repo.UpdateExecutorIfUnmodified(ctx, ex, observed))
	stored, err := repo.GetExecutor(ctx, id)
	require.NoError(t, err)
	require.Equal(t, "Updated", stored.Name)
}
