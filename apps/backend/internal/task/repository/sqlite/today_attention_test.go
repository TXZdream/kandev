package sqlite

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/kandev/kandev/internal/task/models"
	v1 "github.com/kandev/kandev/pkg/api/v1"
)

func TestTodayAttentionTaskIDs(t *testing.T) {
	repo := newRepoForSessionTests(t)
	ctx := context.Background()
	now := time.Now().UTC()
	for _, id := range []string{"blocked", "permission", "question", "archived", "temporary", "other", "automation", "quiet"} {
		task := &models.Task{ID: id, Title: id, WorkspaceID: "one", State: v1.TaskStateBlocked}
		switch id {
		case "permission", "quiet":
			task.State = v1.TaskStateInProgress
		case "temporary":
			task.IsEphemeral = true
		case "other":
			task.WorkspaceID = "two"
		case "automation":
			task.Origin = models.TaskOriginAutomationRun
		}
		require.NoError(t, repo.CreateTask(ctx, task))
	}
	require.NoError(t, repo.ArchiveTask(ctx, "archived"))
	seed := func(id, session string, kind models.MessageType) {
		require.NoError(t, repo.CreateTaskSession(ctx, &models.TaskSession{ID: session, TaskID: id, State: models.TaskSessionStateWaitingForInput}))
		createPendingActionTurn(t, repo, id, session, "turn-"+session, now, now)
		createPendingActionMessage(t, repo, "msg-"+session, id, session, "turn-"+session, kind, "pending", now)
	}
	seed("question", "question-session", models.MessageTypeClarificationRequest)
	seed("permission", "permission-session", models.MessageTypePermissionRequest)
	seed("permission", "second-session", models.MessageTypeClarificationRequest)
	ids, err := repo.ListTodayAttentionTaskIDs(ctx, "one")
	require.NoError(t, err)
	require.Equal(t, []string{"blocked", "permission"}, ids)
}
