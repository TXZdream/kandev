package handlers

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"

	mcporigin "github.com/kandev/kandev/internal/mcp/origin"
	"github.com/kandev/kandev/internal/task/models"
	"github.com/kandev/kandev/internal/task/service"
	wf "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

func newReviewFixture(t *testing.T) contentFixture {
	t.Helper()
	f := newContentFixture(t)
	h := f.handlers
	h.SetReviewService(service.NewReviewService(f.repo, nil, testLogger(t)))
	h.SetReviewRunner(&stubReviewRunner{})
	h.registerReviewHandlers(&guardedMCPDispatcher{Dispatcher: f.dispatcher, handlers: h})
	return f
}

func TestReviewOperatorControlsRejectAgentCalls(t *testing.T) {
	f := newReviewFixture(t)
	for _, action := range []string{ws.ActionTaskReviewClear, ws.ActionTaskReviewFindingUpdate, ws.ActionTaskReviewRun, ws.ActionTaskReviewCancel} {
		assertWSError(t, f.send(t, action, map[string]any{}), ws.ErrorCodeUnknownAction)
	}
	for _, ctx := range []context.Context{mcporigin.WithTrustedInternalCall(context.Background()), mcporigin.WithTrustedExternalTransport(context.Background())} {
		resp, err := f.dispatcher.Dispatch(ctx, makeWSMessage(t, ws.ActionTaskReviewClear, map[string]any{"task_id": f.task.ID}))
		require.NoError(t, err)
		assertWSError(t, resp, ws.ErrorCodeUnknownAction)
	}
}

func TestReviewPublicationUndoRestoresReplacedFinding(t *testing.T) {
	ctx := context.Background()
	f := newReviewFixture(t)
	publish := func(body string) *wf.WorkspaceChange {
		finding := validFindingPayload()
		finding["body"] = "private-" + body
		return f.write(t, ws.ActionMCPPublishReviewFindings, map[string]any{"summary": "private-summary", "findings": []any{finding}})
	}
	snapshot := func() *service.TaskReview {
		review, err := f.handlers.reviewService.GetTaskReview(ctx, f.task.ID)
		require.NoError(t, err)
		return review
	}
	first := publish("first")
	prior := snapshot()
	require.Len(t, prior.Findings, 1)
	second := publish("second")
	next := snapshot()
	require.Len(t, next.Findings, 1)
	require.Equal(t, "private-second", next.Findings[0].Body)
	var conflict *wf.ChangeConflictError
	_, err := f.handlers.workflowCtrl.UndoChange(ctx, f.task.WorkspaceID, first.ID)
	require.ErrorAs(t, err, &conflict)
	require.NotNil(t, conflict.Blocking)
	require.Equal(t, second.ID, conflict.Blocking.ID)
	f.undo(t, second)
	require.Equal(t, prior, snapshot())
	f.undo(t, first)
	require.Empty(t, snapshot().Runs)
	require.Empty(t, snapshot().Findings)
	last := publish("third")
	_, err = f.handlers.reviewService.UpdateFindingStatus(ctx, snapshot().Findings[0].ID, models.ReviewFindingResolved)
	require.NoError(t, err)
	_, err = f.handlers.workflowCtrl.UndoChange(ctx, f.task.WorkspaceID, last.ID)
	require.ErrorAs(t, err, &conflict)
	require.Equal(t, models.ReviewFindingResolved, snapshot().Findings[0].Status)
}
