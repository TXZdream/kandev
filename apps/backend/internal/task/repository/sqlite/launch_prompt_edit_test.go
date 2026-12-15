package sqlite

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/kandev/kandev/internal/task/models"
	"github.com/kandev/kandev/internal/task/repository/repoerrors"
)

func TestLaunchPromptEdit(t *testing.T) {
	t.Run("sqlite", func(t *testing.T) { checkLaunchPromptEdit(t, newRepoForSessionTests(t)) })
	t.Run("postgres", func(t *testing.T) { checkLaunchPromptEdit(t, openPostgresRepo(t)) })
}

func checkLaunchPromptEdit(t *testing.T, r *Repository) {
	t.Helper()
	ctx := context.Background()
	const id = "waiting-for-work"
	seedWalkthroughTask(t, ctx, r, id)
	initial := map[string]any{"counter": json.Number("9007199254740993"), models.CeilingLaunchPayloadKey: map[string]any{"prompt": "original", "profile": "p"}}
	require.NoError(t, r.SetTaskMetadataKey(ctx, id, models.MetaKeyDeferredLaunch, initial))
	write := func(title string, edit *models.LaunchPromptEdit) (*models.TaskFieldUpdateResult, error) {
		return r.UpdateTaskFieldsWithParentAdmission(ctx, id, models.TaskFieldUpdate{Title: &title, LaunchPrompt: edit}, nil)
	}
	changed, err := write("first", &models.LaunchPromptEdit{Prompt: "edited"})
	require.NoError(t, err)
	read := func() map[string]any {
		launch, _, err := r.GetTaskDeferredLaunch(ctx, id)
		require.NoError(t, err)
		return launch
	}
	launch := read()
	require.Equal(t, "edited", launch["prompt"])
	require.Equal(t, "edited", launch[models.CeilingLaunchPayloadKey].(map[string]any)["prompt"])
	undo := &models.LaunchPromptEdit{Restore: changed.PriorPrompt, ExpectedVersion: changed.LaunchVersion}
	_, err = write("restored", undo)
	require.NoError(t, err)
	require.Equal(t, initial, read())
	_, err = write("stale", undo)
	require.ErrorIs(t, err, repoerrors.ErrTaskVersionConflict)
	removed, err := r.RemoveTaskMetadataKey(ctx, id, models.MetaKeyDeferredLaunch)
	require.NoError(t, err)
	require.True(t, removed)
	_, err = write("late", undo)
	require.ErrorIs(t, err, repoerrors.ErrNoPendingDeferredLaunch)
	require.Nil(t, read())
	task, err := r.GetTask(ctx, id)
	require.NoError(t, err)
	require.Equal(t, "restored", task.Title)
}
