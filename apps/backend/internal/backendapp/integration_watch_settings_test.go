package backendapp

import (
	"context"
	"encoding/json"
	"strings"
	"testing"

	"github.com/jmoiron/sqlx"
	"github.com/stretchr/testify/require"

	"github.com/kandev/kandev/internal/auth/authn"
	"github.com/kandev/kandev/internal/github"
	"github.com/kandev/kandev/internal/gitlab"
	"github.com/kandev/kandev/internal/integrations/watchguard"
	"github.com/kandev/kandev/internal/jira"
	"github.com/kandev/kandev/internal/linear"
	"github.com/kandev/kandev/internal/sentry"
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

func TestIntegrationSettingsFields(t *testing.T) {
	t.Run("sqlite", func(t *testing.T) {
		db, err := sqlx.Open("sqlite3", ":memory:")
		require.NoError(t, err)
		db.SetMaxOpenConns(1)
		t.Cleanup(func() { require.NoError(t, db.Close()) })
		checkIntegrationSettings(t, db)
	})
	t.Run("postgres", func(t *testing.T) {
		checkIntegrationSettings(t, testutil.OpenIsolatedPostgres(t, testutil.PostgresDSNFromEnv(t)))
	})
}

func checkIntegrationSettings(t *testing.T, db *sqlx.DB) {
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
	seedIssueWatches(t, ctx, db, ops)
	gh, err := github.NewStore(db, db)
	require.NoError(t, err)
	ghService := github.NewService(nil, github.AuthMethodNone, nil, gh, nil, newTestLogger())
	t.Cleanup(ghService.Stop)
	ops.deps.github = ghService
	t.Run("github_settings", func(t *testing.T) { checkGitHubSettingsPatch(t, ctx, ops) })
	require.NoError(t, gh.CreateIssueWatch(ctx, &github.IssueWatch{ID: "issue", WorkspaceID: "ws"}))
	require.NoError(t, gh.CreateReviewWatch(ctx, &github.ReviewWatch{ID: "review", WorkspaceID: "ws"}))
	for _, domain := range registry.Domains() {
		kind := domain.ResourceType
		if !strings.HasSuffix(kind, "_watch") {
			continue
		}
		t.Run(kind, func(t *testing.T) {
			checkWatchPatch(t, ctx, ops, kind)
		})
	}
}

func seedIssueWatches(t *testing.T, ctx context.Context, db *sqlx.DB, ops *settingsOperations) {
	j, err := jira.NewStore(db, db)
	require.NoError(t, err)
	l, err := linear.NewStore(db, db)
	require.NoError(t, err)
	se, err := sentry.NewStore(db, db)
	require.NoError(t, err)
	require.NoError(t, j.CreateIssueWatch(ctx, &jira.IssueWatch{ID: "issue", WorkspaceID: "ws"}))
	require.NoError(t, l.CreateIssueWatch(ctx, &linear.IssueWatch{ID: "issue", WorkspaceID: "ws"}))
	require.NoError(t, se.CreateIssueWatch(ctx, &sentry.IssueWatch{ID: "issue", WorkspaceID: "ws"}))
	js := jira.NewService(j, nil, nil, nil)
	ls := linear.NewService(l, nil, nil, nil)
	ss := sentry.NewService(se, nil, nil, nil)
	js.SetRepositoryLookup(watchRepositoryLookup{})
	ls.SetRepositoryLookup(watchRepositoryLookup{})
	ss.SetRepositoryLookup(watchRepositoryLookup{})
	ops.deps.jira, ops.deps.linear, ops.deps.sentry = js, ls, ss
}

func checkWatchPatch(t *testing.T, ctx context.Context, ops *settingsOperations, kind string) {
	workspace := "ws"
	id := strings.Split(kind, "_")[1]
	fields := watchPatchValues(kind)
	versionKey, repoKey, branchKey, limitKey := "updated_at", "repository_id", "base_branch", "max_inflight_tasks"
	if fields["workflowId"] != nil {
		versionKey, repoKey, branchKey, limitKey = "updatedAt", "repositoryId", "baseBranch", "maxInflightTasks"
	}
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
		require.NoError(t, version.UpdatedAt.UnmarshalText([]byte(read()[versionKey].(string))))
		changes := map[string]json.RawMessage{}
		for key, val := range fields {
			raw, err := json.Marshal(val)
			require.NoError(t, err)
			changes[kind+"."+key] = raw
		}
		_, err := ops.UpdateSettings(watchguard.WithVersion(ctx, version), target, changes, nil)
		return err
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
	checkWatchScope(t, ctx, ops, target, keys)
	require.Subset(t, read(), fields)
	if strings.HasPrefix(kind, "github_") {
		return
	}
	require.Error(t, update(map[string]any{repoKey: "foreign", "prompt": "wrong"}))
	require.Subset(t, read(), fields)
	require.NoError(t, update(map[string]any{"prompt": "later"}))
	require.Equal(t, float64(4), read()[limitKey])
	require.NoError(t, update(map[string]any{limitKey: nil}))
	require.Nil(t, read()[limitKey])
	require.NoError(t, update(map[string]any{branchKey: ""}))
	require.Equal(t, "main", read()[branchKey])
	require.NoError(t, update(map[string]any{repoKey: ""}))
	require.Empty(t, read()[branchKey])
	require.Empty(t, read()[repoKey])
	require.Error(t, update(map[string]any{branchKey: "develop", "prompt": "wrong"}))
	require.Equal(t, "later", read()["prompt"])
}

func watchPatchValues(kind string) map[string]any {
	if !strings.HasPrefix(kind, "git") {
		fields := map[string]any{
			"workflowId": "flow", "workflowStepId": "step", "repositoryId": "local", "baseBranch": "develop",
			"agentProfileId": "agent", "executorProfileId": "executor", "prompt": "prompt", "enabled": true,
			"pollIntervalSeconds": float64(600), "maxInflightTasks": float64(4),
		}
		switch kind {
		case "jira_issue_watch":
			fields["jql"] = "project = DEV"
		case "linear_issue_watch":
			fields["filter"] = map[string]any{"teamKey": "DEV"}
			fields["sortBy"] = "priority"
		case "sentry_issue_watch":
			fields["filter"] = map[string]any{"orgSlug": "team", "projectSlugs": []any{"project"}}
		}
		return fields
	}
	fields := map[string]any{
		"workflow_id": "flow", "workflow_step_id": "step", "agent_profile_id": "agent", "executor_profile_id": "executor",
		"repository_id": "local", "base_branch": "develop", "prompt": "prompt", "enabled": true,
		"poll_interval_seconds": float64(600), "cleanup_policy": "always", "max_inflight_tasks": float64(4),
		"projects": []any{map[string]any{"path": "team/project"}}, "custom_query": "query",
	}
	if strings.Contains(kind, "_review_") {
		fields["review_scope"] = "user_and_teams"
	} else {
		fields["labels"] = []any{"bug"}
	}

	if strings.HasPrefix(kind, "github_") {
		delete(fields, "max_inflight_tasks")
		delete(fields, "base_branch")
		delete(fields, "repository_id")
		delete(fields, "projects")
		fields["repos"] = []any{map[string]any{"owner": "team", "name": "project"}}
	}
	return fields
}

func checkWatchScope(t *testing.T, ctx context.Context, ops *settingsOperations, target settingscatalog.ResourceTarget, keys []string) {
	t.Helper()
	foreign, missing := "other", "deleted"
	wrong, deleted := target, target
	wrong.WorkspaceID = &foreign
	deleted.ResourceID = &missing
	for _, invalid := range []settingscatalog.ResourceTarget{wrong, deleted} {
		_, err := ops.ReadSettings(ctx, invalid, keys)
		require.Error(t, err)
		_, err = ops.ReadIntegrationForConfirmation(ctx, invalid)
		require.Error(t, err)
		_, err = ops.UpdateSettings(ctx, invalid, map[string]json.RawMessage{"prompt": json.RawMessage(`"wrong"`)}, nil)
		require.Error(t, err)
	}
}
