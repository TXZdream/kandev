package repository

import (
	"context"
	"encoding/json"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/kandev/kandev/internal/testutil"
	"github.com/kandev/kandev/internal/workflow/models"
)

func journalChange(id, resource string, at time.Time) *models.WorkspaceChange {
	return &models.WorkspaceChange{
		ID: id, WorkspaceID: "ws", ActorUserID: "user", SessionID: "session", Source: models.ChangeSourceAssistant,
		Kind: models.ChangeKindStepUpdate, ContainerID: "wf", ResourceID: resource,
		Before: json.RawMessage(`{"name":"a"}`), After: json.RawMessage(`{"name":"b"}`), CreatedAt: at,
	}
}

// @covers AC-TASKS-COMMAND-CENTER-001.4, AC-TASKS-COMMAND-CENTER-001.8
func TestChangeJournalRecordsListsAndUndoesOnce(t *testing.T) {
	repo := setupTestRepo(t)
	ctx := context.Background()
	base := time.Date(2026, 12, 10, 9, 0, 0, 0, time.UTC)
	require.NoError(t, repo.InsertChange(ctx, journalChange("c1", "step", base)))
	require.NoError(t, repo.InsertChange(ctx, journalChange("c2", "step", base.Add(time.Minute))))
	require.NoError(t, repo.InsertChange(ctx, journalChange("other-ws", "step", base.Add(2*time.Minute))))
	_, err := repo.db.Exec(`UPDATE workspace_changes SET workspace_id = 'elsewhere' WHERE id = 'other-ws'`)
	require.NoError(t, err)

	other := journalChange("other-session", "different", base.Add(3*time.Minute))
	other.SessionID = "different"
	require.NoError(t, repo.InsertChange(ctx, other))
	filtered, err := repo.ListChanges(ctx, "ws", models.ChangeListOptions{SessionID: "session", Limit: 1})
	require.NoError(t, err)
	require.Len(t, filtered, 1)
	require.Equal(t, "c2", filtered[0].ID)

	listed, err := repo.ListChanges(ctx, "ws", models.ChangeListOptions{Limit: 10})
	require.NoError(t, err)
	require.Len(t, listed, 3)
	require.Equal(t, "other-session", listed[0].ID)
	listed = listed[1:]
	require.Equal(t, "c2", listed[0].ID)
	require.Equal(t, models.ChangeStatusApplied, listed[0].Status)
	require.JSONEq(t, `{"name":"b"}`, string(listed[0].After))

	later, err := repo.LatestChangeAfter(ctx, "step", "c1")
	require.NoError(t, err)
	require.Equal(t, "c2", later.ID)
	none, err := repo.LatestChangeAfter(ctx, "step", "c2")
	require.NoError(t, err)
	require.Nil(t, none)

	undone, err := repo.MarkChangeUndone(ctx, "c2", base.Add(time.Hour))
	require.NoError(t, err)
	require.True(t, undone)
	again, err := repo.MarkChangeUndone(ctx, "c2", base.Add(time.Hour))
	require.NoError(t, err)
	require.False(t, again)
	stored, err := repo.GetChange(ctx, "c2")
	require.NoError(t, err)
	require.Equal(t, models.ChangeStatusUndone, stored.Status)
	require.NotNil(t, stored.UndoneAt)

	_, err = repo.GetChange(ctx, "missing")
	require.ErrorIs(t, err, models.ErrChangeNotFound)
}

func TestChangeJournalSchemaReplays(t *testing.T) {
	checkChangeReplay(t, setupTestRepo(t))
}

func TestPostgresChangeJournalSchemaReplays(t *testing.T) {
	checkChangeReplay(t, setupPostgresDecisionTestRepo(t, testutil.PostgresDSNFromEnv(t), 2))
}

func checkChangeReplay(t *testing.T, repo *Repository) {
	t.Helper()
	ctx := t.Context()
	require.NoError(t, repo.InsertChange(ctx, journalChange("c1", "step", time.Now().UTC())))
	check := func(want bool) {
		t.Helper()
		change, err := repo.GetChange(ctx, "c1")
		require.NoError(t, err)
		require.Equal(t, want, change.ApplyEffective)
	}
	_, err := repo.db.Exec("ALTER TABLE workspace_changes DROP COLUMN apply_effective")
	require.NoError(t, err)
	require.NoError(t, repo.initChangeJournalSchema())
	check(false)
	require.NoError(t, repo.MarkChangeEffective(ctx, "other", "c1"))
	check(false)
	require.NoError(t, repo.MarkChangeEffective(ctx, "ws", "c1"))
	require.NoError(t, repo.initChangeJournalSchema())
	check(true)
	undone, err := repo.MarkChangeUndone(ctx, "c1", time.Now().UTC())
	require.NoError(t, err)
	require.True(t, undone)
	require.NoError(t, repo.MarkChangeEffective(ctx, "ws", "c1"))
	check(false)
}
