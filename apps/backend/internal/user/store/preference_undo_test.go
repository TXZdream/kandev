package store

import (
	"context"
	"testing"

	"github.com/jmoiron/sqlx"
	"github.com/stretchr/testify/require"

	"github.com/kandev/kandev/internal/testutil"
	"github.com/kandev/kandev/internal/user/models"
)

func TestPreferenceUndo(t *testing.T) {
	t.Run("sqlite", func(t *testing.T) {
		db, err := sqlx.Open("sqlite3", ":memory:")
		require.NoError(t, err)
		db.SetMaxOpenConns(1)
		t.Cleanup(func() { require.NoError(t, db.Close()) })
		checkPreferenceUndo(t, db)
	})
	t.Run("postgres", func(t *testing.T) {
		checkPreferenceUndo(t, testutil.OpenIsolatedPostgres(t, testutil.PostgresDSNFromEnv(t)))
	})
}

func checkPreferenceUndo(t *testing.T, db *sqlx.DB) {
	ctx := context.Background()
	r, err := newSQLiteRepositoryWithDB(db, db)
	require.NoError(t, err)
	prior, err := r.GetUserSettings(ctx, DefaultUserID)
	require.NoError(t, err)
	next := *prior
	next.TerminalFontFamily = "private-font"
	next.ConfirmTaskArchive = !prior.ConfirmTaskArchive
	patch := &models.TaskCreateLastUsed{Branch: "private-branch"}
	saved, token, err := r.SavePreferenceEdit(ctx, "ws", prior, &next, patch)
	require.NoError(t, err)
	require.NotEmpty(t, token)
	require.Equal(t, patch.Branch, saved.TaskCreateLastUsed.Branch)
	_, _, err = r.SavePreferenceEdit(ctx, "ws", prior, &next, patch)
	require.ErrorIs(t, err, ErrUserSettingsRevisionConflict)
	r, err = newSQLiteRepositoryWithDB(db, db)
	require.NoError(t, err)
	_, err = r.UndoPreferenceEdit(ctx, "other", "ws", token)
	require.ErrorIs(t, err, ErrPreferenceEditNotFound)
	_, err = r.UndoPreferenceEdit(ctx, DefaultUserID, "foreign", token)
	require.ErrorIs(t, err, ErrPreferenceEditNotFound)
	saved.EscapeCancelsAgent = !prior.EscapeCancelsAgent
	saved, err = r.UpsertUserSettingsPreservingTaskCreateLastUsed(ctx, saved, nil, saved.Revision)
	require.NoError(t, err)
	restored, err := r.UndoPreferenceEdit(ctx, DefaultUserID, "ws", token)
	require.NoError(t, err)
	require.Equal(t, prior.TerminalFontFamily, restored.TerminalFontFamily)
	require.Equal(t, prior.ConfirmTaskArchive, restored.ConfirmTaskArchive)
	require.Equal(t, prior.TaskCreateLastUsed.Branch, restored.TaskCreateLastUsed.Branch)
	require.Equal(t, saved.EscapeCancelsAgent, restored.EscapeCancelsAgent)
	_, err = r.UndoPreferenceEdit(ctx, DefaultUserID, "ws", token)
	require.ErrorIs(t, err, ErrPreferenceEditNotFound)
	checkPreferenceConflict(t, r, restored)
	checkLayoutRestore(t, r)
}

func checkPreferenceConflict(t *testing.T, r *sqliteRepository, prior *models.UserSettings) {
	ctx := context.Background()
	next := *prior
	next.TerminalFontFamily = "initial"
	next.ConfirmTaskArchive = !prior.ConfirmTaskArchive
	saved, token, err := r.SavePreferenceEdit(ctx, "ws", prior, &next, nil)
	require.NoError(t, err)
	saved.TerminalFontFamily = "later"
	_, err = r.UpsertUserSettingsPreservingTaskCreateLastUsed(ctx, saved, nil, saved.Revision)
	require.NoError(t, err)
	_, err = r.UndoPreferenceEdit(ctx, DefaultUserID, "ws", token)
	require.ErrorIs(t, err, ErrUserSettingsRevisionConflict)
	latest, err := r.GetUserSettings(ctx, DefaultUserID)
	require.NoError(t, err)
	require.Equal(t, "later", latest.TerminalFontFamily)
	require.Equal(t, next.ConfirmTaskArchive, latest.ConfirmTaskArchive)
}

func checkLayoutRestore(t *testing.T, r *sqliteRepository) {
	ctx := context.Background()
	prior, err := r.GetUserSettings(ctx, DefaultUserID)
	require.NoError(t, err)
	next := *prior
	layout := models.DefaultSidebarLayout()
	layout.Revision = 1
	layout.UseDefaultVisibility = false
	next.SidebarLayoutsByWorkspace = map[string]models.SidebarLayout{"ws": layout}
	saved, token, err := r.SavePreferenceEdit(ctx, "ws", prior, &next, nil)
	require.NoError(t, err)
	saved.SidebarLayoutsByWorkspace["other"] = layout
	_, err = r.UpsertUserSettingsPreservingTaskCreateLastUsed(ctx, saved, nil, saved.Revision)
	require.NoError(t, err)
	restored, err := r.UndoPreferenceEdit(ctx, DefaultUserID, "ws", token)
	require.NoError(t, err)
	require.Equal(t, int64(2), restored.SidebarLayoutsByWorkspace["ws"].Revision)
	require.True(t, restored.SidebarLayoutsByWorkspace["ws"].UseDefaultVisibility)
	require.Equal(t, layout, restored.SidebarLayoutsByWorkspace["other"])
}

func TestPreferenceUndoConcurrentPostgres(t *testing.T) {
	ctx := context.Background()
	db := testutil.OpenIsolatedPostgres(t, testutil.PostgresDSNFromEnv(t))
	db.SetMaxOpenConns(2)
	db.SetMaxIdleConns(2)
	r, err := newSQLiteRepositoryWithDB(db, db)
	require.NoError(t, err)
	prior, err := r.GetUserSettings(ctx, DefaultUserID)
	require.NoError(t, err)
	next := *prior
	next.PromptSuggestions = !prior.PromptSuggestions
	saved, token, err := r.SavePreferenceEdit(ctx, "ws", prior, &next, nil)
	require.NoError(t, err)
	first, err := db.Conn(ctx)
	require.NoError(t, err)
	require.NoError(t, db.PingContext(ctx))
	require.NoError(t, first.Close())
	require.Equal(t, 2, db.Stats().OpenConnections)
	start := make(chan struct{})
	done := make(chan error, 2)
	for range 2 {
		go func() {
			<-start
			_, undoErr := r.UndoPreferenceEdit(ctx, DefaultUserID, "ws", token)
			done <- undoErr
		}()
	}
	close(start)
	a, b := <-done, <-done
	if a != nil {
		a, b = b, a
	}
	require.NoError(t, a)
	require.ErrorIs(t, b, ErrPreferenceEditNotFound)
	restored, err := r.GetUserSettings(ctx, DefaultUserID)
	require.NoError(t, err)
	require.Equal(t, saved.Revision+1, restored.Revision)
	require.Equal(t, prior.PromptSuggestions, restored.PromptSuggestions)
}
