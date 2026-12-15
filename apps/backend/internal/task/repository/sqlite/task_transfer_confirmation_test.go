package sqlite

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/kandev/kandev/internal/task/models"
	"github.com/kandev/kandev/internal/task/repository/repoerrors"
)

func TestTransferReviewedStep(t *testing.T) {
	t.Run("sqlite", func(t *testing.T) {
		repo, task := seedTaskTransferFixture(t)
		checkReviewedTransfer(t, repo, taskTransferCommand(task))
	})
	t.Run("postgres", func(t *testing.T) {
		repo, tasks := seedPostgresConcurrentTransferTasks(t, 0)
		checkReviewedTransfer(t, repo, postgresRaceTransferCommand(tasks[0], "reviewed"))
	})
}

func checkReviewedTransfer(t *testing.T, repo *Repository, command models.TaskTransferCommand) {
	t.Helper()
	ctx := context.Background()
	step := command.DestinationStepID
	command.DestinationStepID = ""
	command.DestinationStepName = "Work"
	original := command
	command.ReviewedStepID = "removed"
	command.ReviewedStepName = "Work"
	_, err := repo.TransferTask(ctx, command)
	require.ErrorIs(t, err, repoerrors.ErrTaskTransferConflict)
	task, err := repo.GetTask(ctx, command.TaskID)
	require.NoError(t, err)
	require.Equal(t, command.ExpectedSourceWorkspaceID, task.WorkspaceID)
	command.ReviewedStepID = step
	receipt, err := repo.TransferTask(ctx, command)
	require.NoError(t, err)
	require.Equal(t, step, receipt.DestinationStepID)
	replay, found, err := repo.LookupTaskTransferReceipt(ctx, original)
	require.NoError(t, err)
	require.True(t, found)
	require.Equal(t, receipt.OperationID, replay.OperationID)
}
