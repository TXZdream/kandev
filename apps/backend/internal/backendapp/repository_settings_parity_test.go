package backendapp

import (
	"context"
	"encoding/json"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/kandev/kandev/internal/auth/authn"
	"github.com/kandev/kandev/internal/mcp/profile"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/secrets"
	"github.com/kandev/kandev/internal/settingscatalog"
	"github.com/kandev/kandev/internal/task/contract"
	"github.com/kandev/kandev/internal/task/models"
	"github.com/kandev/kandev/internal/task/repository/repoerrors"
	tasksqlite "github.com/kandev/kandev/internal/task/repository/sqlite"
	"github.com/kandev/kandev/internal/task/service"
	"github.com/kandev/kandev/internal/testutil"
)

func TestRepositorySettingsParity(t *testing.T) {
	t.Run("sqlite", func(t *testing.T) {
		db, _ := settingsScriptTemplate.Open(t)
		checkSourceSettings(t, tasksqlite.NewWithInitializedDB(db, db, nil))
	})
	t.Run("postgres", func(t *testing.T) {
		db := testutil.OpenIsolatedPostgres(t, testutil.PostgresDSNFromEnv(t))
		store, err := tasksqlite.NewWithDB(db, db, nil)
		require.NoError(t, err)
		checkSourceSettings(t, store)
	})
}

func checkSourceSettings(t *testing.T, store *tasksqlite.Repository) {
	owner := authn.WithIdentity(t.Context(), authn.Identity{Synthetic: true})
	ctx := mcpscope.WithPrincipal(owner, mcpscope.Principal{Surface: profile.SurfaceKanbanTask, CallerTaskID: "task", CallerSessionID: "session", WorkspaceID: "ws"})
	svc := service.NewService(service.Repos{Workspaces: store, RepoEntities: store, RepositorySets: store, Environments: store}, nil, newTestLogger(), service.RepositoryDiscoveryConfig{})
	registry, err := settingscatalog.DefaultRegistry()
	require.NoError(t, err)
	ops := &settingsOperations{registry: registry, deps: settingsDomainDependencies{task: svc}}
	require.NoError(t, store.CreateWorkspace(ctx, &models.Workspace{ID: "ws", Name: "Team"}))
	for _, id := range []string{"web", "api"} {
		require.NoError(t, store.CreateRepository(ctx, &models.Repository{ID: id, WorkspaceID: "ws", Name: id, DefaultBranch: "main"}))
	}
	t.Run("repository_script", func(t *testing.T) {
		script := &models.RepositoryScript{RepositoryID: "web", Name: "Build", Command: "echo first"}
		require.NoError(t, store.CreateRepositoryScript(ctx, script))
		script, err := store.GetRepositoryScript(ctx, script.ID)
		require.NoError(t, err)
		checkSourcePatch(t, ops, ctx, contract.RepositoryScriptSetting, script.ID, script.UpdatedAt, map[string]any{"name": "Check", "command": "echo ok"})
	})
	t.Run("environment", func(t *testing.T) {
		env := &models.Environment{Name: "Local", Kind: models.EnvironmentKindLocalPC}
		require.NoError(t, store.CreateEnvironment(ctx, env))
		env, err := store.GetEnvironment(ctx, env.ID)
		require.NoError(t, err)
		checkSourcePatch(t, ops, ctx, contract.EnvironmentSetting, env.ID, env.UpdatedAt, map[string]any{"name": "CI", "kind": "docker_image", "dockerfile": "FROM alpine", "build_config": map[string]any{"target": "dev"}, "image_tag": "dev:next", "worktree_root": "/tmp/trees"})
	})
	t.Run("repository_set", func(t *testing.T) {
		set := &models.RepositorySet{WorkspaceID: "ws", Name: "One", Items: []models.RepositorySetItem{{RepositoryID: "web", BaseBranch: "previous"}}}
		require.NoError(t, store.CreateRepositorySet(ctx, set))
		set, err := store.GetRepositorySet(ctx, set.ID)
		require.NoError(t, err)
		members := []any{map[string]any{"repository_id": "api", "base_branch": "release/v2"}, map[string]any{"repository_id": "web", "base_branch": ""}}
		checkSourcePatch(t, ops, ctx, contract.RepositorySetSetting, set.ID, set.UpdatedAt, map[string]any{"name": "Pair", "description": "Dev", "repositories": members})
		set, err = store.GetRepositorySet(ctx, set.ID)
		require.NoError(t, err)
		require.Equal(t, []string{"api", "web"}, set.RepositoryIDs())
		require.Equal(t, "release/v2", set.Items[0].BaseBranch)
		require.Empty(t, set.Items[1].BaseBranch)
		checkSourcePatch(t, ops, ctx, contract.RepositorySetSetting, set.ID, set.UpdatedAt, map[string]any{"repository_ids": []any{"web", "api"}})
		set, err = store.GetRepositorySet(ctx, set.ID)
		require.NoError(t, err)
		require.Empty(t, set.Items[1].BaseBranch)
	})
}

func checkSourcePatch(t *testing.T, ops *settingsOperations, ctx context.Context, kind, id string, version time.Time, fields map[string]any) {
	t.Helper()
	target := settingscatalog.ResourceTarget{ResourceType: kind, ResourceID: &id}
	changes, keys := sourcePatch(t, ops, target, fields)
	if kind != contract.EnvironmentSetting {
		foreign := mcpscope.WithPrincipal(ctx, mcpscope.Principal{Surface: profile.SurfaceKanbanTask, CallerTaskID: "task", CallerSessionID: "session", WorkspaceID: "other"})
		_, err := ops.ReadSettings(foreign, target, keys)
		require.Error(t, err)
		_, err = ops.UpdateSettings(foreign, target, changes, nil)
		require.Error(t, err)
	}
	reviewed := contract.WithReviewedSetting(ctx, contract.ReviewedSetting{Kind: kind, ID: id, Version: version})
	_, err := ops.UpdateSettings(reviewed, target, changes, nil)
	require.NoError(t, err)
	result, err := ops.ReadSettings(ctx, target, keys)
	require.NoError(t, err)
	require.Equal(t, fields, result.(map[string]any)["values"])
	_, err = ops.UpdateSettings(reviewed, target, changes, nil)
	require.ErrorIs(t, err, repoerrors.ErrTaskVersionConflict)
}

func sourcePatch(t *testing.T, ops *settingsOperations, target settingscatalog.ResourceTarget, fields map[string]any) (map[string]json.RawMessage, []string) {
	t.Helper()
	domain, ok := ops.registry.Domain(target.ResourceType)
	require.True(t, ok)
	changes := map[string]json.RawMessage{}
	var keys []string
	for _, field := range domain.Fields {
		v, exists := fields[field.FieldPath]
		if !exists {
			continue
		}
		require.True(t, field.Writable)
		raw, err := json.Marshal(v)
		require.NoError(t, err)
		changes[field.Key] = raw
		keys = append(keys, field.Key)
	}
	require.Len(t, keys, len(fields))
	return changes, keys
}

func TestRepositorySettingsParityFields(t *testing.T) {
	f := checkoutSettingsHarness(t)
	ctx := checkoutSettingsContext(t.Context())
	reg, err := settingscatalog.DefaultRegistry()
	require.NoError(t, err)
	ops := &settingsOperations{registry: reg, deps: settingsDomainDependencies{task: f.api}}
	id := "settings-repo"
	target := settingscatalog.ResourceTarget{ResourceType: "repository", ResourceID: &id}
	path := t.TempDir()
	mustGit(t, path, "init", "-b", "main")
	key, err := secrets.NewMasterKeyProvider(t.TempDir())
	require.NoError(t, err)
	catalog, closeCatalog, err := secrets.Provide(f.db, f.db, key)
	require.NoError(t, err)
	t.Cleanup(func() { require.NoError(t, closeCatalog()) })
	secret := &secrets.SecretWithValue{Secret: secrets.Secret{Name: "Binding", Scope: secrets.ScopeWorkspace, WorkspaceID: "settings-ws"}, Value: "private-value"}
	require.NoError(t, catalog.Create(ctx, secret))
	f.api.SetSecretStore(catalog)
	fields := map[string]any{
		"name": "Widget", "source_type": "provider", "local_path": path, "provider": "github", "provider_repo_id": "42", "provider_host": "https://github.com", "provider_scope": "team", "provider_owner": "acme", "provider_name": "widget",
		"default_branch": "develop", "worktree_branch_prefix": "dev/", "worktree_branch_template": "dev/{title}-{suffix}", "pull_before_worktree": false,
		"setup_script": "echo setup", "cleanup_script": "echo cleanup", "dev_script": "echo dev", "copy_files": ".env",
		"secret_bindings": []any{map[string]any{"key": "TOKEN", "secret_id": secret.ID}},
	}
	changes, keys := sourcePatch(t, ops, target, fields)
	response, err := ops.UpdateSettings(ctx, target, changes, nil)
	require.NoError(t, err)
	read, err := ops.ReadSettings(ctx, target, keys)
	require.NoError(t, err)
	raw, err := json.Marshal([]any{response, read})
	require.NoError(t, err)
	require.NotContains(t, string(raw), secret.Value)
	values := read.(map[string]any)["values"].(map[string]any)
	binding := values["secret_bindings"].([]any)[0].(map[string]any)
	require.Equal(t, secret.ID, binding["secret_id"])
	require.Equal(t, "TOKEN", binding["key"])
	delete(values, "secret_bindings")
	delete(fields, "secret_bindings")
	require.Equal(t, fields, values)
}
