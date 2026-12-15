package watchguard_test

import (
	"context"
	"testing"
	"time"

	"github.com/jmoiron/sqlx"
	_ "github.com/mattn/go-sqlite3"
	"github.com/stretchr/testify/require"

	"github.com/kandev/kandev/internal/integrations/watchguard"
	"github.com/kandev/kandev/internal/testutil"
)

func TestWatchGuard(t *testing.T) {
	t.Run("sqlite", func(t *testing.T) {
		db, err := sqlx.Open("sqlite3", ":memory:")
		require.NoError(t, err)
		t.Cleanup(func() { require.NoError(t, db.Close()) })
		checkGuard(t, db)
	})
	t.Run("postgres", func(t *testing.T) {
		checkGuard(t, testutil.OpenIsolatedPostgres(t, testutil.PostgresDSNFromEnv(t)))
	})
}

func checkGuard(t *testing.T, db *sqlx.DB) {
	ctx := context.Background()
	const kind = "github_issue_watch"
	v := watchguard.Version{Kind: kind, ID: "row", WorkspaceID: "ws", UpdatedAt: time.Now().UTC().Truncate(time.Second)}
	db.MustExec("CREATE TABLE reviewed_watch (id TEXT PRIMARY KEY, workspace_id TEXT, updated_at TIMESTAMP, enabled BOOLEAN)")
	db.MustExec(db.Rebind("INSERT INTO reviewed_watch VALUES (?, ?, ?, ?)"), v.ID, v.WorkspaceID, v.UpdatedAt, false)
	approved := watchguard.WithVersion(ctx, v)
	const q = "UPDATE reviewed_watch SET enabled = ? WHERE id = ?"
	_, err := watchguard.Update(approved, db, "gitlab_issue_watch", q, true, v.ID)
	require.ErrorIs(t, err, watchguard.ErrWatchChanged)
	foreign := v
	foreign.WorkspaceID = "other"
	_, err = watchguard.Update(watchguard.WithVersion(ctx, foreign), db, kind, q, true, v.ID)
	require.ErrorIs(t, err, watchguard.ErrWatchChanged)
	var enabled bool
	require.NoError(t, db.Get(&enabled, "SELECT enabled FROM reviewed_watch"))
	require.False(t, enabled)
	_, err = watchguard.Update(approved, db, kind, q, true, v.ID)
	require.NoError(t, err)
	const named = "UPDATE reviewed_watch SET updated_at = :updated WHERE id = :id"
	row := map[string]any{"updated": v.UpdatedAt.Add(time.Second), "id": v.ID}
	_, err = watchguard.UpdateNamed(approved, db, kind, named, row)
	require.NoError(t, err)
	_, err = watchguard.UpdateNamed(approved, db, kind, named, row)
	require.ErrorIs(t, err, watchguard.ErrWatchChanged)
	_, err = watchguard.Update(approved, db, kind, q, false, v.ID)
	require.ErrorIs(t, err, watchguard.ErrWatchChanged)
	require.NoError(t, db.Get(&enabled, "SELECT enabled FROM reviewed_watch"))
	require.True(t, enabled)
	_, err = watchguard.Update(ctx, db, kind, q, false, v.ID)
	require.NoError(t, err)
}
