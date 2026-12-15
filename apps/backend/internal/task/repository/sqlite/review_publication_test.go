package sqlite

import (
	"context"
	"encoding/json"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/kandev/kandev/internal/task/contract"
	"github.com/kandev/kandev/internal/task/models"
)

func TestReviewBatchUndo(t *testing.T) {
	t.Run("sqlite", func(t *testing.T) { checkReviewBatchUndo(t, newRepoForSessionTests(t)) })
	t.Run("postgres", func(t *testing.T) { checkReviewBatchUndo(t, openPostgresRepo(t)) })
}

func checkReviewBatchUndo(t *testing.T, r *Repository) {
	t.Helper()
	ctx := context.Background()
	const task = "review-undo"
	seedReviewTask(t, ctx, r, task)
	prior := newReviewRun(t, ctx, r, task)
	old := finding(prior.ID, task, "a.go", "issue", 7)
	require.NoError(t, r.CreateTaskReviewFindings(ctx, []*models.TaskReviewFinding{old}))
	original, err := r.GetTaskReviewFinding(ctx, old.ID)
	require.NoError(t, err)
	p := models.ReviewPublication{WorkspaceID: reviewTestWorkspaceID, WorkflowID: "wf-review", TaskID: task}
	run := models.TaskReviewRun{ID: "added", TaskID: task, Trigger: models.ReviewTriggerAgent, CreatedAt: time.Now().UTC(), Status: models.ReviewRunCompleted}
	next := finding(run.ID, task, "a.go", "issue", 7)
	next.Body = "new"
	keys := []models.ReviewFindingKey{next.SupersedeKey()}
	require.Error(t, r.PublishReviewBatch(ctx, &p, &run, []*models.TaskReviewFinding{next, next}, keys))
	_, err = r.GetTaskReviewRun(ctx, run.ID)
	require.ErrorIs(t, err, models.ErrTaskReviewRunNotFound)
	publish := func() {
		require.NoError(t, r.PublishReviewBatch(ctx, &p, &run, []*models.TaskReviewFinding{next}, keys))
		require.Len(t, p.Replaced, 1)
	}
	publish()
	raw, err := json.Marshal(p)
	require.NoError(t, err)
	var saved models.ReviewPublication
	require.NoError(t, json.Unmarshal(raw, &saved))
	saved.WorkflowID = "moved"
	require.ErrorIs(t, r.UndoReviewBatch(ctx, &saved), contract.ErrContentChanged)
	saved.WorkflowID = p.WorkflowID
	require.NoError(t, r.UndoReviewBatch(ctx, &saved))
	restored, err := r.GetTaskReviewFinding(ctx, old.ID)
	require.NoError(t, err)
	require.Equal(t, original, restored)
	publish()
	_, err = r.TransitionTaskReviewFindingStatus(ctx, next.ID, models.ReviewFindingDismissed)
	require.NoError(t, err)
	require.ErrorIs(t, r.UndoReviewBatch(ctx, &p), contract.ErrContentChanged)
	findings, err := r.ListTaskReviewFindings(ctx, task)
	require.NoError(t, err)
	require.Len(t, findings, 1)
	require.Equal(t, models.ReviewFindingDismissed, findings[0].Status)
}
