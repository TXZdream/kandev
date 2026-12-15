package backendapp

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/kandev/kandev/internal/auth/authn"
	"github.com/kandev/kandev/internal/settingscatalog"
	"github.com/kandev/kandev/internal/task/models"
	tasksqlite "github.com/kandev/kandev/internal/task/repository/sqlite"
	"github.com/kandev/kandev/internal/task/service"
	"github.com/kandev/kandev/internal/testutil"
)

func TestExecutorSettingsParity(t *testing.T) {
	t.Run("sqlite", func(t *testing.T) {
		db, _ := settingsScriptTemplate.Open(t)
		checkExecutorSettings(t, tasksqlite.NewWithInitializedDB(db, db, nil))
	})
	t.Run("postgres", func(t *testing.T) {
		db := testutil.OpenIsolatedPostgres(t, testutil.PostgresDSNFromEnv(t))
		store, err := tasksqlite.NewWithDB(db, db, nil)
		require.NoError(t, err)
		checkExecutorSettings(t, store)
	})
}

func checkExecutorSettings(t *testing.T, store *tasksqlite.Repository) {
	ctx := authn.WithIdentity(t.Context(), authn.Identity{UserID: "alice", Role: authn.RoleAdmin})
	gate := &settingsScriptSnapshot{Repository: store}
	svc := service.NewService(service.Repos{Executors: gate}, nil, newTestLogger(), service.RepositoryDiscoveryConfig{})
	registry, err := settingscatalog.DefaultRegistry()
	require.NoError(t, err)
	ops := &settingsOperations{registry: registry, deps: settingsDomainDependencies{task: svc}}
	ex := &models.Executor{ID: "custom", Name: "Local", Type: models.ExecutorTypeLocal, OwnerUserID: "alice", Status: models.ExecutorStatusActive}
	require.NoError(t, store.CreateExecutor(ctx, ex))
	t.Run("executor", func(t *testing.T) {
		fields := map[string]any{"owner_user_id": nil, "name": "Builder", "type": "local_docker", "status": "disabled", "resumable": true, "config": map[string]string{"image_tag": "private-image"}}
		expected := map[string]any{"config": map[string]any{"image_tag": "[redacted]", "redacted": true}}
		checkExecutorFields(t, ctx, ops, "executor", ex.ID, fields, expected)
		saved, err := store.GetExecutor(ctx, ex.ID)
		require.NoError(t, err)
		require.Empty(t, saved.OwnerUserID)
		require.Equal(t, "private-image", saved.Config["image_tag"])
	})
	profile := &models.ExecutorProfile{ID: "personal", ExecutorID: ex.ID, OwnerUserID: "alice", Name: "Profile", Config: map[string]string{"docker_network": "private-network", "image_tag": "old", "token": models.ExecutorProfileSecretReference("private-vault")}}
	require.NoError(t, store.CreateExecutorProfile(ctx, profile))
	t.Run("profile", func(t *testing.T) {
		target := settingscatalog.ResourceTarget{ResourceType: "executor_profile", ResourceID: &profile.ID}
		before, err := ops.ReadSettings(ctx, target, []string{"executor_profile.config"})
		require.NoError(t, err)
		require.Equal(t, map[string]any{"image_tag": "old"}, before.(map[string]any)["values"].(map[string]any)["config"])
		fields := map[string]any{"owner_user_id": nil, "name": "Shared", "mcp_policy": "allow", "prepare_script": "echo prepare", "cleanup_script": "echo cleanup", "config": map[string]string{"image_tag": "updated"}, "env_vars": []any{map[string]string{"key": "MODE", "value": "private-value"}}}
		expected := map[string]any{"config": map[string]any{"image_tag": "updated"}, "env_vars": []any{map[string]any{"key": "MODE", "value": "[redacted]", "redacted": true}}}
		checkExecutorFields(t, ctx, ops, "executor_profile", profile.ID, fields, expected)
		saved, err := store.GetExecutorProfile(ctx, profile.ID)
		require.NoError(t, err)
		require.Equal(t, "private-network", saved.Config["docker_network"])
		require.Equal(t, "updated", saved.Config["image_tag"])
		require.Empty(t, saved.OwnerUserID)
		require.Equal(t, []models.ProfileEnvVar{{Key: "MODE", Value: "private-value"}}, saved.EnvVars)
	})
	t.Run("operator_only", func(t *testing.T) {
		target := settingscatalog.ResourceTarget{ResourceType: "executor_profile", ResourceID: &profile.ID}
		before, err := store.GetExecutorProfile(ctx, profile.ID)
		require.NoError(t, err)
		changes := map[string]json.RawMessage{"executor_profile.config": json.RawMessage(`{"docker_network":"other"}`), "name": json.RawMessage(`"Unexpected"`)}
		_, err = ops.UpdateSettings(ctx, target, changes, nil)
		require.ErrorContains(t, err, "reserved for operator")
		after, err := store.GetExecutorProfile(ctx, profile.ID)
		require.NoError(t, err)
		require.Equal(t, before, after)
	})
	t.Run("concurrent_operator_edit", func(t *testing.T) {
		target := settingscatalog.ResourceTarget{ResourceType: "executor_profile", ResourceID: &profile.ID}
		gate.afterRead = func(ctx context.Context) error {
			current, err := store.GetExecutorProfile(ctx, profile.ID)
			if err != nil {
				return err
			}
			current.Config["docker_network"] = "updated-network"
			return store.UpdateExecutorProfile(ctx, current)
		}
		_, err := ops.UpdateSettings(ctx, target, map[string]json.RawMessage{"config": json.RawMessage(`{"image_tag":"stale"}`)}, nil)
		require.Error(t, err)
		current, err := store.GetExecutorProfile(ctx, profile.ID)
		require.NoError(t, err)
		require.Equal(t, "updated-network", current.Config["docker_network"])
		require.NotEqual(t, "stale", current.Config["image_tag"])
	})

}

func checkExecutorFields(t *testing.T, ctx context.Context, ops *settingsOperations, kind, id string, fields, expected map[string]any) {
	t.Helper()
	target := settingscatalog.ResourceTarget{ResourceType: kind, ResourceID: &id}
	changes, keys := sourcePatch(t, ops, target, fields)
	foreign := authn.WithIdentity(ctx, authn.Identity{UserID: "bob", Role: authn.RoleMember})
	_, err := ops.ReadSettings(foreign, target, keys)
	require.Error(t, err)
	_, err = ops.UpdateSettings(foreign, target, changes, nil)
	require.Error(t, err)
	response, err := ops.UpdateSettings(ctx, target, changes, nil)
	require.NoError(t, err)
	read, err := ops.ReadSettings(ctx, target, keys)
	require.NoError(t, err)
	payload, err := json.Marshal([]any{response, read})
	require.NoError(t, err)
	require.NotContains(t, string(payload), "private-")
	for key, v := range expected {
		fields[key] = v
	}
	require.Equal(t, fields, read.(map[string]any)["values"])
}
