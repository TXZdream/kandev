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
	pool "github.com/kandev/kandev/internal/db"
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
	systemsettings "github.com/kandev/kandev/internal/system/settings"
	"github.com/kandev/kandev/internal/system/storage"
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
	settings, err := systemsettings.NewStore(pool.NewPool(db, db))
	require.NoError(t, err)
	return settingsDomainDependencies{storage: storage.NewSettingsStore(settings), utility: us.NewService(a), editors: es.NewService(e, nil, nil), notifications: nc.NewController(ns.NewService(n, nil, nil, log, nil, false)), runtimeFlags: runtimeflags.NewService(flags, runtimeflags.Options{})}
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
	for kind, fields := range managedPatches() {
		t.Run(kind+"_patch", func(t *testing.T) {
			j.records = nil
			checkManagedPatch(t, ops, ctx, kind, fields)
			require.Empty(t, j.records)
		})
	}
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

func managedPatches() map[string]map[string]any {
	return map[string]map[string]any{
		review.Utility:      {"name": "Summaries", "description": "Short summaries", "prompt": "Summarize this", "agent_id": "agent-2", "model": "model-2", "agent_profile_id": "profile", "profile_binding_state": "explicit", "enabled": true},
		review.Editor:       {"name": "Hosted", "kind": "custom_hosted_url", "config": map[string]any{"url": "https://editor.example.com"}, "enabled": true},
		review.Notification: {"name": "Status", "type": "webhook", "config": map[string]any{"url": "https://hooks.example.com/private-path", "secret": "private-secret"}, "events": []any{ns.EventTaskSessionTurnFinished}, "enabled": true},
		review.Storage: {
			"enabled": true, "check_interval_hours": float64(12), "idle_for_minutes": float64(35), "orphan_grace_hours": float64(72), "quarantine_retention_hours": float64(96),
			"workspaces.enabled": false, "workspaces.dependency_cleanup_enabled": true, "kandev_containers.enabled": false, "temporary_artifacts.enabled": true,
			"go_cache.enabled": true, "go_cache.max_bytes": float64(2 << 30), "go_cache.allow_cleanup_while_busy": true,
			"docker.dedicated_daemon_acknowledged": true, "docker.build_cache_enabled": true, "docker.build_cache_keep_bytes": float64(3 << 30),
			"docker.build_cache_unused_hours": float64(48), "docker.unused_images_enabled": true, "docker.unused_images_hours": float64(120),
		},
	}
}

func checkManagedPatch(t *testing.T, ops *settingsOperations, ctx context.Context, kind string, fields map[string]any) {
	id := "sample"
	target := settingscatalog.ResourceTarget{ResourceType: kind, ResourceID: &id}
	if kind == review.Storage {
		target.ResourceID = nil
	}
	require.NoError(t, ops.registry.ValidateTarget(target))
	domain, ok := ops.registry.Domain(kind)
	require.True(t, ok)
	changes := map[string]json.RawMessage{}
	var keys []string
	for _, field := range domain.Fields {
		if !field.Writable {
			continue
		}
		require.Contains(t, fields, field.FieldPath)
		val, err := json.Marshal(fields[field.FieldPath])
		require.NoError(t, err)
		keys = append(keys, field.Key)
		changes[field.Key] = val
	}
	require.Len(t, keys, len(fields))
	current, err := ops.ReadManagedSetting(ctx, target)
	require.NoError(t, err)
	approved := review.WithState(ctx, current)
	var options map[string]json.RawMessage
	if kind == review.Storage {
		_, err = ops.UpdateSettings(approved, target, changes, nil)
		require.ErrorIs(t, err, storage.ErrDedicatedDockerConfirmation)
		options = map[string]json.RawMessage{"confirm_dedicated_docker": json.RawMessage("true")}
	}
	response, err := ops.UpdateSettings(approved, target, changes, options)
	require.NoError(t, err)
	result, err := ops.ReadSettings(ctx, target, keys)
	require.NoError(t, err)
	if kind == review.Notification {
		saved, err := ops.deps.notifications.ProviderForReview(ctx, id)
		require.NoError(t, err)
		require.Equal(t, fields["config"], saved.Config)
		public, err := json.Marshal([]any{response, result})
		require.NoError(t, err)
		require.NotContains(t, string(public), "private-")
		fields["config"] = map[string]any{"url": "[redacted]", "secret": "[redacted]", "redacted": true}
	}
	require.Equal(t, fields, result.(map[string]any)["values"])
	_, err = ops.UpdateSettings(approved, target, changes, options)
	require.ErrorIs(t, err, review.ErrChanged)
}
