package backendapp

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/jmoiron/sqlx"
	"github.com/stretchr/testify/require"

	"github.com/kandev/kandev/internal/auth/authn"
	"github.com/kandev/kandev/internal/gitlab"
	"github.com/kandev/kandev/internal/integrations/watchguard"
	"github.com/kandev/kandev/internal/settingscatalog"
	"github.com/kandev/kandev/internal/testutil"
)

type watchRepositoryLookup struct{}

func (watchRepositoryLookup) GetRepository(_ context.Context, id string) (string, string, bool) {
	if id == "local" {
		return "ws", "main", true
	}
	return "other", "main", true
}

func TestGitLabWatchSettingsFields(t *testing.T) {
	t.Run("sqlite", func(t *testing.T) {
		db, err := sqlx.Open("sqlite3", ":memory:")
		require.NoError(t, err)
		db.SetMaxOpenConns(1)
		t.Cleanup(func() { require.NoError(t, db.Close()) })
		checkGitLabWatchSettings(t, db)
	})
	t.Run("postgres", func(t *testing.T) {
		checkGitLabWatchSettings(t, testutil.OpenIsolatedPostgres(t, testutil.PostgresDSNFromEnv(t)))
	})
}

func checkGitLabWatchSettings(t *testing.T, db *sqlx.DB) {
	db.MustExec("CREATE TABLE workspaces (id TEXT PRIMARY KEY, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)")
	db.MustExec("CREATE TABLE tasks (id TEXT PRIMARY KEY,workspace_id TEXT NOT NULL DEFAULT '',archived_at TIMESTAMP)")
	db.MustExec("INSERT INTO workspaces (id) VALUES ('ws')")
	store, err := gitlab.NewStore(db, db)
	require.NoError(t, err)
	svc := gitlab.NewService("", nil, "none", nil, nil)
	svc.SetStore(store)
	svc.SetRepositoryLookup(watchRepositoryLookup{})
	registry, err := settingscatalog.DefaultRegistry()
	require.NoError(t, err)
	ops := &settingsOperations{registry: registry, deps: settingsDomainDependencies{gitlab: svc}}
	ctx := authn.WithIdentity(t.Context(), authn.Identity{Synthetic: true})
	require.NoError(t, store.CreateReviewWatch(ctx, &gitlab.ReviewWatch{ID: "review", WorkspaceID: "ws"}))
	require.NoError(t, store.CreateIssueWatch(ctx, &gitlab.IssueWatch{ID: "issue", WorkspaceID: "ws"}))
	for _, id := range []string{"review", "issue"} {
		t.Run(id, func(t *testing.T) {
			checkGitLabWatchPatch(t, ctx, ops, id)
		})
	}
}

func checkGitLabWatchPatch(t *testing.T, ctx context.Context, ops *settingsOperations, id string) {
	workspace := "ws"
	kind := "gitlab_" + id + "_watch"
	target := settingscatalog.ResourceTarget{ResourceType: kind, WorkspaceID: &workspace, ResourceID: &id}
	read := func() map[string]any {
		row, err := ops.ReadIntegrationForConfirmation(ctx, target)
		require.NoError(t, err)
		raw, err := json.Marshal(row)
		require.NoError(t, err)
		var values map[string]any
		require.NoError(t, json.Unmarshal(raw, &values))
		return values
	}
	update := func(fields map[string]any) error {
		var version watchguard.Version
		version.Kind, version.WorkspaceID, version.ID = kind, workspace, id
		require.NoError(t, version.UpdatedAt.UnmarshalText([]byte(read()["updated_at"].(string))))
		changes := map[string]json.RawMessage{}
		for key, val := range fields {
			raw, err := json.Marshal(val)
			require.NoError(t, err)
			changes[kind+"."+key] = raw
		}
		_, err := ops.UpdateSettings(watchguard.WithVersion(ctx, version), target, changes, nil)
		return err
	}
	fields := map[string]any{
		"workflow_id": "flow", "workflow_step_id": "step", "agent_profile_id": "agent", "executor_profile_id": "executor",
		"repository_id": "local", "base_branch": "develop", "prompt": "prompt", "enabled": true,
		"poll_interval_seconds": float64(600), "cleanup_policy": "always", "max_inflight_tasks": float64(4),
		"projects": []any{map[string]any{"path": "team/project"}}, "custom_query": "query",
	}
	if id == "review" {
		fields["review_scope"] = "user_and_teams"
	} else {
		fields["labels"] = []any{"bug"}
	}
	require.NoError(t, update(fields))
	domain, ok := ops.registry.Domain(kind)
	require.True(t, ok)
	var keys []string
	for _, field := range domain.Fields {
		if field.Writable {
			keys = append(keys, field.Key)
		}
	}
	require.Len(t, keys, len(fields))
	result, err := ops.ReadSettings(ctx, target, keys)
	require.NoError(t, err)
	require.Equal(t, fields, result.(map[string]any)["values"])
	require.Subset(t, read(), fields)
	require.Error(t, update(map[string]any{"repository_id": "foreign", "prompt": "wrong"}))
	require.Subset(t, read(), fields)
	require.NoError(t, update(map[string]any{"prompt": "later"}))
	require.Equal(t, float64(4), read()["max_inflight_tasks"])
	require.NoError(t, update(map[string]any{"max_inflight_tasks": nil}))
	require.Nil(t, read()["max_inflight_tasks"])
	require.NoError(t, update(map[string]any{"base_branch": ""}))
	require.Equal(t, "main", read()["base_branch"])
	require.NoError(t, update(map[string]any{"repository_id": ""}))
	require.Empty(t, read()["base_branch"])
	require.Empty(t, read()["repository_id"])
	require.Error(t, update(map[string]any{"base_branch": "develop", "prompt": "wrong"}))
	require.Equal(t, "later", read()["prompt"])
}
