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
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/settingscatalog"
	usercontroller "github.com/kandev/kandev/internal/user/controller"
	userservice "github.com/kandev/kandev/internal/user/service"
	"github.com/kandev/kandev/internal/user/store"
	wf "github.com/kandev/kandev/internal/workflow/models"
)

type preferenceRecorder struct{ records []wf.ResourceChange }

func (j *preferenceRecorder) RecordResourceChange(_ context.Context, c wf.ResourceChange) *wf.WorkspaceChange {
	j.records = append(j.records, c)
	return nil
}

func TestAssistantPreferencePrivacy(t *testing.T) {
	db, err := sqlx.Open("sqlite3", ":memory:")
	require.NoError(t, err)
	db.SetMaxOpenConns(1)
	t.Cleanup(func() { require.NoError(t, db.Close()) })
	repo, _, err := store.Provide(db, db)
	require.NoError(t, err)
	log, err := logger.NewFromZap(zap.NewNop())
	require.NoError(t, err)
	svc := userservice.NewService(repo, nil, log)
	journal := &preferenceRecorder{}
	svc.SetPreferenceJournal(journal)
	registry, err := settingscatalog.DefaultRegistry()
	require.NoError(t, err)
	ops := &settingsOperations{user: usercontroller.NewController(svc), registry: registry}
	owner := authn.WithIdentity(context.Background(), authn.Identity{Synthetic: true})
	ctx := mcpscope.WithPrincipal(owner, mcpscope.Principal{WorkspaceID: "ws", CallerTaskID: "task", CallerSessionID: "session"})
	original, err := svc.GetUserSettings(ctx)
	require.NoError(t, err)
	changes := map[string]json.RawMessage{"user_settings.terminal_font_family": json.RawMessage(`"private-font"`)}
	for range 2 {
		result, err := ops.UpdateSettings(ctx, settingscatalog.ResourceTarget{ResourceType: "user_settings"}, changes, nil)
		require.NoError(t, err)
		require.NotContains(t, result, "settings")
	}
	require.Len(t, journal.records, 1)
	record := journal.records[0]
	payload, err := json.Marshal(record)
	require.NoError(t, err)
	require.NotContains(t, string(payload), "private-font")
	after, err := json.Marshal(record.After)
	require.NoError(t, err)
	c := &wf.WorkspaceChange{WorkspaceID: record.WorkspaceID, ContainerID: record.ContainerID, ResourceID: record.ResourceID, After: after}
	foreign := authn.WithIdentity(context.Background(), authn.Identity{UserID: "other"})
	require.ErrorIs(t, svc.UndoPreferences(foreign, c), wf.ErrChangeNotFound)
	require.NoError(t, svc.UndoPreferences(owner, c))
	got, err := svc.GetUserSettings(ctx)
	require.NoError(t, err)
	require.Equal(t, original.TerminalFontFamily, got.TerminalFontFamily)
}
