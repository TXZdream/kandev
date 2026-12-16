package service

import (
	"testing"

	"github.com/kandev/kandev/internal/task/models"
	"github.com/stretchr/testify/require"
)

func TestQueuedTurnActorIsSessionScoped(t *testing.T) {
	svc, _, repo := createTestService(t)
	setupTestTask(t, repo)
	ctx := WithQueuedTurnActor(t.Context(), "queued", "sender")
	for _, id := range []string{"queued", "other"} {
		require.NoError(t, repo.CreateTaskSession(ctx, &models.TaskSession{ID: id, TaskID: "task-123", State: models.TaskSessionStateRunning}))
		turn, err := svc.StartTurn(ctx, id)
		require.NoError(t, err)
		if id == "queued" {
			require.Equal(t, "sender", turn.Metadata[models.TurnMetaKeyTurnChangeActorUserID])
		} else {
			require.NotContains(t, turn.Metadata, models.TurnMetaKeyTurnChangeActorUserID)
		}
	}
}
