package sqlite

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/kandev/kandev/internal/task/contract"
	"github.com/kandev/kandev/internal/task/models"
)

func TestReviewedPlanDeletionPreservesLaterComments(t *testing.T) {
	t.Run("sqlite", func(t *testing.T) { checkPlanDeletion(t, newRepoForSessionTests(t)) })
	t.Run("postgres", func(t *testing.T) { checkPlanDeletion(t, openPostgresRepo(t)) })
}

func checkPlanDeletion(t *testing.T, repo *Repository) {
	t.Helper()
	ctx := context.Background()
	const taskID = "reviewed-plan"
	seedWalkthroughTask(t, ctx, repo, taskID)
	require.NoError(t, repo.CreateTaskPlan(ctx, &models.TaskPlan{TaskID: taskID, Content: "Plan"}))
	preview := func() contract.TaskContentVersion {
		plan, err := repo.GetTaskPlan(ctx, taskID)
		require.NoError(t, err)
		require.NotNil(t, plan)
		return contract.TaskContentVersion{ID: plan.ID, TaskID: taskID, WorkspaceID: "ws-wt", UpdatedAt: plan.UpdatedAt, WriteVersion: plan.WriteVersion, CommentsRevision: plan.CommentsRevision}
	}
	original := preview()
	_, err := repo.CreateTaskPlanComment(ctx, &models.TaskPlanComment{ID: "new-feedback", TaskID: taskID, PlanID: original.ID, Body: "New", SelectedText: "Plan", AnchorTo: 4})
	require.NoError(t, err)
	require.ErrorIs(t, repo.DeleteTaskPlan(contract.WithReviewedTaskDeletion(ctx, original), taskID), contract.ErrContentChanged)
	current := preview()
	require.Greater(t, current.CommentsRevision, original.CommentsRevision)
	require.NoError(t, repo.DeleteTaskPlan(contract.WithReviewedTaskDeletion(ctx, current), taskID))
}
