package orchestrator

import (
	"context"
	"testing"

	"github.com/kandev/kandev/internal/task/models"
	"github.com/stretchr/testify/require"
)

func TestStopTaskForCoordinatorChecksReviewedSessionInsideGuard(t *testing.T) {
	ctx := t.Context()
	base := setupTestRepo(t)
	seedTaskAndSession(t, base, "task-held", "session-held", models.TaskSessionStateRunning)
	task, err := base.GetTask(ctx, "task-held")
	require.NoError(t, err)
	session, err := base.GetTaskSession(ctx, "session-held")
	require.NoError(t, err)
	stop := ReviewedTaskStop{TaskID: task.ID, WorkspaceID: task.WorkspaceID, ParentID: task.ParentID, Title: task.Title, Sessions: map[string]StopSessionIdentity{session.ID: StopIdentity(session, "")}}
	ctx = WithReviewedTaskStop(ctx, stop)
	repo := &coordinatorStopRepoHooks{repoStore: base, getSessionFunc: func(context.Context, string) (*models.TaskSession, error) {
		changed := *session
		changed.QueueIncarnationID = "replacement"
		return &changed, nil
	}}
	svc := newCoordinatorStopTestService(repo, newMockTaskRepo(), &mockAgentManager{})
	require.NoError(t, svc.checkStopSelection(ctx, task.ID, []*models.TaskSession{session}))
	_, err = svc.StopTaskForCoordinator(ctx, task.ID)
	require.ErrorIs(t, err, errTaskStopChanged)
}
