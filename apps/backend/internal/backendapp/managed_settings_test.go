package backendapp

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/jmoiron/sqlx"
	_ "github.com/mattn/go-sqlite3"
	"github.com/stretchr/testify/require"
	"go.uber.org/zap"

	"github.com/kandev/kandev/internal/auth/authn"
	"github.com/kandev/kandev/internal/common/logger"
	em "github.com/kandev/kandev/internal/editors/models"
	es "github.com/kandev/kandev/internal/editors/service"
	estore "github.com/kandev/kandev/internal/editors/store"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	nc "github.com/kandev/kandev/internal/notifications/controller"
	nm "github.com/kandev/kandev/internal/notifications/models"
	ns "github.com/kandev/kandev/internal/notifications/service"
	nstore "github.com/kandev/kandev/internal/notifications/store"
	"github.com/kandev/kandev/internal/runtimeflags"
	"github.com/kandev/kandev/internal/settingscatalog"
	"github.com/kandev/kandev/internal/settingscatalog/review"
	"github.com/kandev/kandev/internal/testutil"
	"github.com/kandev/kandev/internal/user/store"
	um "github.com/kandev/kandev/internal/utility/models"
	us "github.com/kandev/kandev/internal/utility/service"
	ustore "github.com/kandev/kandev/internal/utility/store"
	wf "github.com/kandev/kandev/internal/workflow/models"
)

func TestManagedSettingsWrites(t *testing.T) {
	t.Run("sqlite", func(t *testing.T) {
		db, err := sqlx.Open("sqlite3", ":memory:")
		require.NoError(t, err)
		db.SetMaxOpenConns(1)
		t.Cleanup(func() { require.NoError(t, db.Close()) })
		checkManagedWrites(t, db)
	})
	t.Run("postgres", func(t *testing.T) {
		checkManagedWrites(t, testutil.OpenIsolatedPostgres(t, testutil.PostgresDSNFromEnv(t)))
	})
}

func managedFixture(t *testing.T, db *sqlx.DB) settingsDomainDependencies {
	ctx := context.Background()
	log, err := logger.NewFromZap(zap.NewNop())
	require.NoError(t, err)
	a, _, err := ustore.Provide(db, db)
	require.NoError(t, err)
	require.NoError(t, a.CreateAgent(ctx, &um.UtilityAgent{ID: "sample", Name: "Example", Prompt: "private-prompt", AgentID: "agent", Model: "model"}))
	e, _, err := estore.Provide(db, db)
	require.NoError(t, err)
	require.NoError(t, e.CreateEditor(ctx, &em.Editor{ID: "sample", Name: "Example", Kind: "custom_command", Type: "custom-test", Config: json.RawMessage(`{"command":"private-command"}`)}))
	n, _, err := nstore.Provide(ctx, db, db)
	require.NoError(t, err)
	require.NoError(t, n.CreateProvider(ctx, &nm.Provider{ID: "sample", UserID: store.DefaultUserID, Name: "Example", Type: nm.ProviderTypeLocal}))
	flags, err := runtimeflags.NewSQLiteStore(db, db)
	require.NoError(t, err)
	return settingsDomainDependencies{utility: us.NewService(a), editors: es.NewService(e, nil, nil), notifications: nc.NewController(ns.NewService(n, nil, nil, log, nil, false)), runtimeFlags: runtimeflags.NewService(flags, runtimeflags.Options{})}
}

func checkManagedWrites(t *testing.T, db *sqlx.DB) {
	deps := managedFixture(t, db)
	j := &providerRecorder{}
	deps.workflow = j
	reg, err := settingscatalog.DefaultRegistry()
	require.NoError(t, err)
	ops := &settingsOperations{registry: reg, deps: deps}
	owner := authn.WithIdentity(context.Background(), authn.Identity{Synthetic: true})
	ctx := mcpscope.WithPrincipal(owner, mcpscope.Principal{WorkspaceID: "ws", CallerTaskID: "task", CallerSessionID: "session"})
	for _, kind := range []string{review.Utility, review.Editor, review.Notification} {
		t.Run(kind, func(t *testing.T) {
			j.records = nil
			id := "sample"
			target := settingscatalog.ResourceTarget{ResourceType: kind, ResourceID: &id}
			current, err := ops.ReadManagedSetting(ctx, target)
			require.NoError(t, err)
			reviewed := review.WithState(ctx, current)
			_, err = ops.UpdateSettings(reviewed, target, map[string]json.RawMessage{"name": json.RawMessage(`"Edited"`)}, nil)
			require.NoError(t, err)
			require.Len(t, j.records, 1)
			rc := j.records[0]
			before, err := json.Marshal(rc.Before)
			require.NoError(t, err)
			after, err := json.Marshal(rc.After)
			require.NoError(t, err)
			require.NotContains(t, string(before)+string(after), "private-")
			_, err = ops.UpdateSettings(reviewed, target, map[string]json.RawMessage{"enabled": json.RawMessage("true")}, nil)
			require.ErrorIs(t, err, review.ErrChanged)
			c := &wf.WorkspaceChange{Kind: rc.Kind, ResourceID: id, WorkspaceID: "ws", ContainerID: "ws", Before: before, After: after}
			public, err := json.Marshal(c)
			require.NoError(t, err)
			if kind == review.Notification {
				require.NotContains(t, string(public), "Edited")
				require.NotContains(t, string(public), current.Owner)
			} else {
				require.Contains(t, string(public), "Edited")
			}
			require.Error(t, ops.undoManagedMetadata(context.Background(), c))
			require.NoError(t, ops.undoManagedMetadata(owner, c))
			restored, err := ops.ReadManagedSetting(ctx, target)
			require.NoError(t, err)
			require.Equal(t, current.Name, restored.Name)
			require.ErrorIs(t, ops.undoManagedMetadata(owner, c), wf.ErrChangeResourceChanged)
		})
	}
	checkOverrideGuard(t, ops, ctx)
}

func checkOverrideGuard(t *testing.T, ops *settingsOperations, ctx context.Context) {
	id := "features.office"
	target := settingscatalog.ResourceTarget{ResourceType: review.Runtime, ResourceID: &id}
	apply := func(state review.State, value string) error {
		_, err := ops.UpdateSettings(review.WithState(ctx, state), target, map[string]json.RawMessage{"override": json.RawMessage(value)}, nil)
		return err
	}
	absent, err := ops.ReadManagedSetting(ctx, target)
	require.NoError(t, err)
	require.NoError(t, apply(absent, "false"))
	require.ErrorIs(t, apply(absent, "true"), review.ErrChanged)
	disabled, err := ops.ReadManagedSetting(ctx, target)
	require.NoError(t, err)
	require.NoError(t, apply(disabled, "true"))
	require.ErrorIs(t, apply(disabled, "null"), review.ErrChanged)
	enabled, err := ops.ReadManagedSetting(ctx, target)
	require.NoError(t, err)
	require.NoError(t, apply(enabled, "null"))
	reset, err := ops.ReadManagedSetting(ctx, target)
	require.NoError(t, err)
	require.Nil(t, reset.Override)
}
