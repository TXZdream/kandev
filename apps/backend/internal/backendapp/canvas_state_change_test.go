package backendapp

import (
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/kandev/kandev/internal/db"
	"github.com/kandev/kandev/internal/task/repository/sqlite"
	"github.com/kandev/kandev/internal/testutil"

	"github.com/kandev/kandev/internal/canvas"
	mcphandlers "github.com/kandev/kandev/internal/mcp/handlers"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/plugins/instances"
	"github.com/kandev/kandev/internal/plugins/state"
	"github.com/kandev/kandev/internal/task/models"
	wf "github.com/kandev/kandev/internal/workflow/models"
	"github.com/kandev/kandev/internal/workflow/repository"
	workflowservice "github.com/kandev/kandev/internal/workflow/service"
)

func TestCanvasStateJournal(t *testing.T) {
	t.Run("SQLite", func(t *testing.T) { checkCanvasStateJournal(t, newCoordinatorTestPool(t)) })
	t.Run("Postgres", func(t *testing.T) {
		conn := testutil.OpenIsolatedPostgres(t, testutil.PostgresDSNFromEnv(t))
		checkCanvasStateJournal(t, db.NewPool(conn, conn))
	})
}

func checkCanvasStateJournal(t *testing.T, pool *db.Pool) {
	t.Helper()
	log := newTestLogger()
	_, err := sqlite.NewWithDB(pool.Writer(), pool.Reader(), log)
	require.NoError(t, err)
	repo, err := repository.NewWithDB(pool.Writer(), pool.Reader(), log)
	require.NoError(t, err)
	journal := workflowservice.NewService(repo, log)
	t.Cleanup(func() { _ = journal.Close() })
	store, err := state.NewInstanceStore(pool)
	require.NoError(t, err)
	catalog, err := instances.NewStore(pool)
	require.NoError(t, err)
	ctx := mcpscope.WithPrincipal(t.Context(), mcpscope.Principal{CallerTaskID: "t", CallerSessionID: "s", WorkspaceID: "w"})
	require.NoError(t, catalog.Create(ctx, instances.Instance{ID: "i", PluginID: "app", SourceKind: instances.SourceLocalCanvas, ScopeKind: canvas.ScopeTask, WorkspaceID: "w", TaskID: "t", Status: canvas.StatusActive}))
	instance, err := catalog.Get(ctx, "i")
	require.NoError(t, err)
	item := &canvas.Canvas{ID: "c", Title: "Roadmap", PluginInstanceID: "i", ScopeKind: canvas.ScopeTask, DataScopeKind: canvas.ScopeTask, WorkspaceID: "w", TaskID: "t", Status: canvas.StatusActive, GrantGeneration: instance.GrantGeneration}
	task := &models.Task{ID: "t", WorkspaceID: "w", WorkflowID: "flow"}
	req := mcphandlers.CanvasSetStateRequest{CanvasID: "c", Key: "secret-key", Value: json.RawMessage(`"secret-new"`)}
	write := func() *wf.WorkspaceChange {
		_, err := writeCanvasState(ctx, journal, store, task, item, req)
		require.NoError(t, err)
		changes, err := repo.ListChanges(ctx, "w", wf.ChangeListOptions{Limit: 1})
		require.NoError(t, err)
		require.Len(t, changes, 1)
		change := changes[0]
		require.Equal(t, wf.ChangeKindCanvasState, change.Kind)
		require.Equal(t, "s", change.SessionID)
		public, err := json.Marshal(change)
		require.NoError(t, err)
		require.NotContains(t, string(public), "secret")
		require.Contains(t, string(public), "Roadmap")
		return change
	}
	svc := &canvasAuthoringService{journal: journal}
	_, err = svc.setState(t.Context(), store, task, item, req)
	require.Error(t, err)
	_, err = svc.setState(ctx, store, task, item, req)
	require.Error(t, err)
	_, err = writeCanvasState(wf.WithoutJournal(ctx), journal, store, task, item, req)
	require.Error(t, err)
	first := write()
	require.NoError(t, restoreCanvasState(ctx, store, item, first))
	deleted, found, err := store.Get(ctx, "i", req.Key)
	require.NoError(t, err)
	require.False(t, found)
	require.Equal(t, int64(2), deleted.Revision)
	_, err = store.Set(ctx, "i", req.Key, json.RawMessage(`"secret-old"`), nil, "browser")
	require.NoError(t, err)
	second := write()
	_, err = store.Set(ctx, "i", "other", json.RawMessage("true"), nil, "browser")
	require.NoError(t, err)
	require.NoError(t, restoreCanvasState(ctx, store, item, second))
	prior, found, err := store.Get(ctx, "i", req.Key)
	require.NoError(t, err)
	require.True(t, found)
	require.JSONEq(t, `"secret-old"`, string(prior.Value))
	third := write()
	_, err = store.Set(ctx, "i", req.Key, req.Value, nil, "browser")
	require.NoError(t, err)
	require.ErrorIs(t, restoreCanvasState(ctx, store, item, third), wf.ErrChangeResourceChanged)
	fourth := write()
	require.NoError(t, catalog.Archive(ctx, "i"))
	require.ErrorIs(t, restoreCanvasState(ctx, store, item, fourth), wf.ErrChangeResourceChanged)
}
