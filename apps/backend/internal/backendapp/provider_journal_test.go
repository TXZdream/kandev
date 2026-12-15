package backendapp

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/jmoiron/sqlx"
	_ "github.com/mattn/go-sqlite3"
	"github.com/stretchr/testify/require"

	"github.com/kandev/kandev/internal/auth/authn"
	"github.com/kandev/kandev/internal/github"
	"github.com/kandev/kandev/internal/jira"
	"github.com/kandev/kandev/internal/linear"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/sentry"
	"github.com/kandev/kandev/internal/settingscatalog"
	"github.com/kandev/kandev/internal/testutil"
	wf "github.com/kandev/kandev/internal/workflow/models"
	wfservice "github.com/kandev/kandev/internal/workflow/service"
)

type providerRecorder struct {
	settingsWorkflowService
	records []wf.ResourceChange
	inverse wfservice.ChangeInverse
}

func (j *providerRecorder) RecordResourceChange(_ context.Context, c wf.ResourceChange) *wf.WorkspaceChange {
	j.records = append(j.records, c)
	return nil
}

func (j *providerRecorder) RegisterChangeInverse(kind wf.ChangeKind, f wfservice.ChangeInverse) {
	if kind == wf.ChangeKindIntegrationDefault {
		j.inverse = f
	}
}

func TestProviderDefaultJournal(t *testing.T) {
	t.Run("sqlite", func(t *testing.T) {
		db, err := sqlx.Open("sqlite3", ":memory:")
		require.NoError(t, err)
		db.SetMaxOpenConns(1)
		t.Cleanup(func() { require.NoError(t, db.Close()) })
		checkProviderDefaults(t, db)
	})
	t.Run("postgres", func(t *testing.T) {
		checkProviderDefaults(t, testutil.OpenIsolatedPostgres(t, testutil.PostgresDSNFromEnv(t)))
	})
}

func seedProviderDefaults(t *testing.T, db *sqlx.DB, workspace string) settingsDomainDependencies {
	ctx := context.Background()
	j, err := jira.NewStore(db, db)
	require.NoError(t, err)
	l, err := linear.NewStore(db, db)
	require.NoError(t, err)
	se, err := sentry.NewStore(db, db)
	require.NoError(t, err)
	require.NoError(t, j.UpsertConfigForWorkspace(ctx, workspace, &jira.JiraConfig{SiteURL: "https://private.invalid", Email: "private@example.org", AuthMethod: "api_token", DefaultProjectKey: "OLD"}))
	require.NoError(t, l.UpsertConfigForWorkspace(ctx, workspace, &linear.LinearConfig{AuthMethod: "api_key", DefaultTeamKey: "OLD"}))
	require.NoError(t, se.CreateInstance(ctx, &sentry.SentryConfig{ID: "inst", WorkspaceID: workspace, Name: "OLD", AuthMethod: sentry.AuthMethodAuthToken, URL: sentry.DefaultSentryURL}))
	return settingsDomainDependencies{jira: jira.NewService(j, nil, nil, nil), linear: linear.NewService(l, nil, nil, nil), sentry: sentry.NewService(se, nil, nil, nil)}
}

func checkProviderDefaults(t *testing.T, db *sqlx.DB) {
	workspace := "ws"
	deps := seedProviderDefaults(t, db, workspace)
	j := &providerRecorder{}
	deps.workflow = j
	registry, err := settingscatalog.DefaultRegistry()
	require.NoError(t, err)
	op := newSettingsOperations(registry, nil, nil, deps)
	owner := authn.WithIdentity(context.Background(), authn.Identity{Synthetic: true})
	for _, tc := range []struct{ kind, key string }{{"jira_settings", "defaultProjectKey"}, {"linear_settings", "defaultTeamKey"}, {"sentry_instance", "name"}} {
		t.Run(tc.kind, func(t *testing.T) {
			j.records = nil
			target := settingscatalog.ResourceTarget{ResourceType: tc.kind, WorkspaceID: &workspace}
			if tc.kind == "sentry_instance" {
				id := "inst"
				target.ResourceID = &id
			}
			edit := func(ws, value string) error {
				ctx := mcpscope.WithPrincipal(owner, mcpscope.Principal{WorkspaceID: ws, CallerTaskID: "task", CallerSessionID: "session"})
				raw, err := json.Marshal(value)
				require.NoError(t, err)
				_, err = op.UpdateSettings(ctx, target, map[string]json.RawMessage{tc.kind + "." + tc.key: raw}, nil)
				return err
			}
			require.Error(t, edit("other", "wrong"))
			require.NoError(t, edit(workspace, "NEW"))
			require.NoError(t, edit(workspace, "NEW"))
			require.Len(t, j.records, 1)
			c := j.records[0]
			before, err := json.Marshal(c.Before)
			require.NoError(t, err)
			after, err := json.Marshal(c.After)
			require.NoError(t, err)
			require.NotContains(t, string(before)+string(after), "private")
			require.Contains(t, string(before), "OLD")
			require.Contains(t, string(after), "NEW")
			change := &wf.WorkspaceChange{WorkspaceID: c.WorkspaceID, ResourceID: c.ResourceID, ContainerID: c.ContainerID, Before: before, After: after}
			require.NotNil(t, j.inverse)
			require.Error(t, j.inverse(context.Background(), change))
			require.NoError(t, j.inverse(owner, change))
			require.NoError(t, edit(workspace, "OLD"))
			require.Len(t, j.records, 1)
			require.NoError(t, edit(workspace, "NEW"))
			require.NoError(t, edit(workspace, "LATER"))
			require.ErrorIs(t, j.inverse(owner, change), wf.ErrChangeResourceChanged)
		})
	}
}

func TestGitHubPresetRestore(t *testing.T) {
	old := json.RawMessage(`[{"query":"private-old"}]`)
	current := &github.WorkspaceSettings{WorkspaceID: "ws", SavedPresets: old}
	edited := json.RawMessage(`[{"query":"private-new"}]`)
	before, after := presetDiff(current, &github.UpdateWorkspaceSettingsRequest{SavedPresetsSet: true, SavedPresets: &edited})
	current.SavedPresets = edited
	current.DefaultQueryPresets = json.RawMessage(`{"issue":["later"]}`)
	req, err := restorePresets(current, before, after)
	require.NoError(t, err)
	require.True(t, req.SavedPresetsSet)
	require.False(t, req.DefaultQueriesSet)
	require.JSONEq(t, string(old), string(*req.SavedPresets))
	public, err := json.Marshal(wf.WorkspaceChange{Kind: wf.ChangeKindGitHubPresets, Before: old, After: edited})
	require.NoError(t, err)
	require.NotContains(t, string(public), "private-")
	current.SavedPresets = json.RawMessage("[]")
	_, err = restorePresets(current, before, after)
	require.ErrorIs(t, err, wf.ErrChangeResourceChanged)
}

func checkGitHubSettingsPatch(t *testing.T, ctx context.Context, ops *settingsOperations) {
	workspace := "ws"
	journal := &providerRecorder{}
	ops.deps.workflow = journal
	target := settingscatalog.ResourceTarget{ResourceType: githubSettingsResource, WorkspaceID: &workspace}
	domain, ok := ops.registry.Domain(target.ResourceType)
	require.True(t, ok)
	var keys []string
	for _, field := range domain.Fields {
		if field.Writable {
			keys = append(keys, field.Key)
		}
	}
	read := func() map[string]any {
		result, err := ops.ReadSettings(ctx, target, keys)
		require.NoError(t, err)
		return result.(map[string]any)["values"].(map[string]any)
	}
	fields := map[string]json.RawMessage{
		"repo_scope_mode":           json.RawMessage(`"selected"`),
		"repo_scope_orgs":           json.RawMessage(`["org"]`),
		"repo_scope_repos":          json.RawMessage(`[{"owner":"team","name":"project"}]`),
		"task_git_credentials_mode": json.RawMessage(`"executor"`),
		savedPresetsField:           json.RawMessage(`[{"query":"private-old"}]`),
		queryPresetsField:           json.RawMessage(`{"issue":["old"]}`),
	}
	require.Len(t, keys, len(fields))
	qualified := map[string]json.RawMessage{}
	for key, raw := range fields {
		qualified[githubSettingsResource+"."+key] = raw
	}
	_, err := ops.UpdateSettings(ctx, target, qualified, nil)
	require.NoError(t, err)
	desired, err := json.Marshal(fields)
	require.NoError(t, err)
	actual, err := json.Marshal(read())
	require.NoError(t, err)
	require.JSONEq(t, string(desired), string(actual))
	conversation := mcpscope.WithPrincipal(ctx, mcpscope.Principal{WorkspaceID: workspace, CallerTaskID: "task", CallerSessionID: "session"})
	edit := map[string]json.RawMessage{savedPresetsField: json.RawMessage(`[{"query":"private-new"}]`), queryPresetsField: json.RawMessage("null")}
	_, err = ops.UpdateSettings(conversation, target, edit, nil)
	require.NoError(t, err)
	require.Len(t, journal.records, 1)
	require.Empty(t, read()[queryPresetsField])
	require.Equal(t, []any{map[string]any{"query": "private-new"}}, read()[savedPresetsField])
	record := journal.records[0]
	before, err := json.Marshal(record.Before)
	require.NoError(t, err)
	after, err := json.Marshal(record.After)
	require.NoError(t, err)
	change := &wf.WorkspaceChange{WorkspaceID: workspace, ContainerID: record.ContainerID, ResourceID: record.ResourceID, Before: before, After: after}
	_, err = ops.UpdateSettings(ctx, target, map[string]json.RawMessage{"repo_scope_mode": json.RawMessage(`"all"`), "task_git_credentials_mode": json.RawMessage(`"managed"`)}, nil)
	require.NoError(t, err)
	require.NoError(t, ops.undoGitHubPresets(ctx, change))
	restored := read()
	require.Equal(t, "all", restored["repo_scope_mode"])
	require.Equal(t, "managed", restored["task_git_credentials_mode"])
	require.Equal(t, []any{map[string]any{"query": "private-old"}}, restored[savedPresetsField])
	require.Equal(t, map[string]any{"issue": []any{"old"}}, restored[queryPresetsField])
	require.ErrorIs(t, ops.undoGitHubPresets(ctx, change), wf.ErrChangeResourceChanged)
}
