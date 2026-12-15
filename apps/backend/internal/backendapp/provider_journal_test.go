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
