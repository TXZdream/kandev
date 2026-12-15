package github

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/kandev/kandev/internal/testutil"
)

func TestGitHubSettingsVersion(t *testing.T) {
	t.Run("sqlite", func(t *testing.T) { checkGitHubVersion(t, newTestStore(t)) })
	t.Run("postgres", func(t *testing.T) {
		db := testutil.OpenIsolatedPostgres(t, testutil.PostgresDSNFromEnv(t))
		db.MustExec(`CREATE TABLE workspaces(id TEXT PRIMARY KEY); CREATE TABLE tasks(id TEXT PRIMARY KEY,workspace_id TEXT NOT NULL,archived_at TIMESTAMPTZ); INSERT INTO workspaces VALUES ('ws-version')`)
		store, err := NewStore(db, db)
		require.NoError(t, err)
		checkGitHubVersion(t, store)
	})
}

func checkGitHubVersion(t *testing.T, store *Store) {
	ctx := context.Background()
	const workspace = "ws-version"
	absent := time.Time{}
	mode := TaskGitCredentialsModeExecutor
	req := &UpdateWorkspaceSettingsRequest{WorkspaceID: workspace, ExpectedVersion: &absent, TaskGitCredentialsMode: &mode}
	saved, err := store.PatchWorkspaceSettings(ctx, req)
	require.NoError(t, err)
	require.Equal(t, mode, saved.TaskGitCredentialsMode)
	mode = TaskGitCredentialsModeManaged
	_, err = store.PatchWorkspaceSettings(ctx, req)
	require.ErrorIs(t, err, ErrWorkspaceSettingsConflict)
	req.ExpectedVersion = &saved.UpdatedAt
	_, err = store.PatchWorkspaceSettings(ctx, req)
	require.NoError(t, err)
	mode = TaskGitCredentialsModeExecutor
	_, err = store.PatchWorkspaceSettings(ctx, req)
	require.ErrorIs(t, err, ErrWorkspaceSettingsConflict)
	current, err := store.GetWorkspaceSettings(ctx, workspace)
	require.NoError(t, err)
	require.Equal(t, TaskGitCredentialsModeManaged, current.TaskGitCredentialsMode)
	require.NoError(t, store.DeleteWorkspaceSettings(ctx, workspace))
	_, err = store.PatchWorkspaceSettings(ctx, req)
	require.ErrorIs(t, err, ErrWorkspaceSettingsConflict)
}
