package store

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestProfileVersionGuardsFullEditsAndEnabledOnlyUpdates(t *testing.T) {
	repo := newFreshRepo(t)
	ctx := context.Background()
	id := seedAgentProfile(t, repo, "Original", "observed-agent")
	profile, err := repo.GetAgentProfile(ctx, id)
	require.NoError(t, err)
	observed := WithProfileVersion(ctx, profile.UpdatedAt)
	_, err = repo.UpdateAgentProfileEnabled(observed, id, false)
	require.NoError(t, err)
	profile.Name = "Stale"
	require.ErrorIs(t, repo.UpdateAgentProfileWithEnabledIntent(observed, profile, nil), ErrProfileChanged)
	_, err = repo.UpdateAgentProfileEnabled(observed, id, true)
	require.ErrorIs(t, err, ErrProfileChanged)
	saved, err := repo.GetAgentProfile(ctx, id)
	require.NoError(t, err)
	require.Equal(t, "Original", saved.Name)
	require.False(t, saved.Enabled)
}
