package store

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/kandev/kandev/internal/agent/settings/models"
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

func TestAgentVersionRejectsStaleWritesAndProfileCreation(t *testing.T) {
	repo := newFreshRepo(t)
	ctx := context.Background()
	agent := &models.Agent{Name: "parent-agent"}
	require.NoError(t, repo.CreateAgent(ctx, agent))
	observed := WithAgentVersion(ctx, agent.ID, agent.UpdatedAt)
	agent.MCPConfigPath = "new-path"
	require.NoError(t, repo.UpdateAgent(ctx, agent))
	agent.MCPConfigPath = "stale-path"
	require.ErrorIs(t, repo.UpdateAgent(observed, agent), ErrProfileChanged)
	require.ErrorIs(t, repo.CreateAgentProfile(observed, &models.AgentProfile{AgentID: agent.ID, Name: "Stale"}), ErrProfileChanged)
	profiles, err := repo.ListAgentProfiles(ctx, agent.ID)
	require.NoError(t, err)
	require.Empty(t, profiles)
	saved, err := repo.GetAgent(ctx, agent.ID)
	require.NoError(t, err)
	require.Equal(t, "new-path", saved.MCPConfigPath)
}
