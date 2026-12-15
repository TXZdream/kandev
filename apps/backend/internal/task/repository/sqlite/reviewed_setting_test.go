package sqlite

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/kandev/kandev/internal/task/contract"
	"github.com/kandev/kandev/internal/task/models"
	"github.com/kandev/kandev/internal/task/repository/repoerrors"
	"github.com/kandev/kandev/internal/testutil"
)

func TestReviewedSettingsConditionalWrites(t *testing.T) {
	t.Run("sqlite", func(t *testing.T) { checkReviewedSettings(t, newRepoForSetTests(t)) })
	t.Run("postgres", func(t *testing.T) {
		db := testutil.OpenIsolatedPostgres(t, testutil.PostgresDSNFromEnv(t))
		r, err := NewWithDB(db, db, nil)
		require.NoError(t, err)
		checkReviewedSettings(t, r)
	})
}

func checkReviewedSettings(t *testing.T, r *Repository) {
	ctx := context.Background()
	set := setFixture(t, r)
	require.NoError(t, r.CreateRepositorySet(ctx, set))
	set, err := r.GetRepositorySet(ctx, set.ID)
	require.NoError(t, err)
	approve := func(kind, id string, version time.Time) context.Context {
		return contract.WithReviewedSetting(ctx, contract.ReviewedSetting{Kind: kind, ID: id, Version: version})
	}
	script := &models.RepositoryScript{RepositoryID: "repo-web", Name: "Build", Command: "echo first"}
	require.NoError(t, r.CreateRepositoryScript(ctx, script))
	script, err = r.GetRepositoryScript(ctx, script.ID)
	require.NoError(t, err)
	scriptCtx := approve(contract.RepositoryScriptSetting, script.ID, script.UpdatedAt)
	script.Command = "echo reviewed"
	require.NoError(t, r.UpdateRepositoryScript(scriptCtx, script))
	script.Command = "echo stale"
	require.ErrorIs(t, r.UpdateRepositoryScript(scriptCtx, script), repoerrors.ErrTaskVersionConflict)
	got, err := r.GetRepositoryScript(ctx, script.ID)
	require.NoError(t, err)
	require.Equal(t, "echo reviewed", got.Command)

	env := &models.Environment{Name: "Build", Kind: models.EnvironmentKindDockerImage, ImageTag: "first"}
	require.NoError(t, r.CreateEnvironment(ctx, env))
	env, err = r.GetEnvironment(ctx, env.ID)
	require.NoError(t, err)
	envCtx := approve(contract.EnvironmentSetting, env.ID, env.UpdatedAt)
	env.ImageTag = "approved"
	require.NoError(t, r.UpdateEnvironment(envCtx, env))
	env.ImageTag = "stale"
	require.ErrorIs(t, r.UpdateEnvironment(envCtx, env), repoerrors.ErrTaskVersionConflict)
	saved, err := r.GetEnvironment(ctx, env.ID)
	require.NoError(t, err)
	require.Equal(t, "approved", saved.ImageTag)

	setCtx := approve(contract.RepositorySetSetting, set.ID, set.UpdatedAt)
	name := "New name"
	require.NoError(t, r.PatchRepositorySet(setCtx, set.ID, &models.RepositorySetPatch{Name: &name}))
	items := []models.RepositorySetItem{{RepositoryID: "repo-orders"}}
	require.ErrorIs(t, r.PatchRepositorySet(setCtx, set.ID, &models.RepositorySetPatch{Items: &items}), repoerrors.ErrTaskVersionConflict)
	current, err := r.GetRepositorySet(ctx, set.ID)
	require.NoError(t, err)
	require.Equal(t, name, current.Name)
	assertRepositoryIDs(t, repositoryIDsOf(current), "repo-web", "repo-gateway", "repo-orders")
}
