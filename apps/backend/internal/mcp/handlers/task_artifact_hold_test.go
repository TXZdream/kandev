package handlers

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"

	mcpprofile "github.com/kandev/kandev/internal/mcp/profile"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/task/models"
	"github.com/kandev/kandev/internal/task/service"
	wf "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

func TestWalkthroughDeleteRequiresCurrentApproval(t *testing.T) {
	for _, action := range []string{ws.ActionMCPDeleteWalkthrough, ws.ActionTaskWalkthroughDelete} {
		t.Run(action, func(t *testing.T) {
			ctx := context.Background()
			svc, repo, parent, child := newWorkspaceSourceAuthorizationFixture(t)
			f := newHoldFixture(t)
			f.handlers.taskSvc = svc
			f.handlers.walkthroughService = service.NewWalkthroughService(repo, nil, testLogger(t))
			create := func(title string) {
				err := repo.CreateTaskWalkthrough(ctx, &models.TaskWalkthrough{TaskID: child.ID, Title: title, Steps: []models.WalkthroughStep{{File: "private.go", Line: 1, Text: "private text"}}})
				require.NoError(t, err)
			}
			read := func() *models.TaskWalkthrough {
				row, err := repo.GetTaskWalkthrough(ctx, child.ID)
				require.NoError(t, err)
				return row
			}
			send := func(workspace string) *ws.Message {
				p := mcpscope.Principal{WorkspaceID: workspace, CallerTaskID: parent.ID, CallerSessionID: "session", Surface: mcpprofile.SurfaceKanbanTask}
				response, err := f.dispatcher.Dispatch(mcpscope.WithPrincipal(ctx, p), makeWSMessage(t, action, map[string]string{"task_id": child.ID}))
				require.NoError(t, err)
				return response
			}
			create("Initial")
			id := holdIDFrom(t, send(parent.WorkspaceID))
			require.Equal(t, "Initial", read().Title)
			preview, err := f.handlers.workflowSvc.GetHold(ctx, id)
			require.NoError(t, err)
			require.NotContains(t, string(preview.Payload), "private")
			require.Equal(t, "Initial", preview.Affected[0].Name)
			assertWSError(t, send("other"), ws.ErrorCodeNotFound)
			create("Replaced")
			stale, err := f.handlers.ConfirmHold(ctx, parent.WorkspaceID, id)
			require.NoError(t, err)
			require.Equal(t, wf.HoldStatusFailed, stale.Status)
			require.Equal(t, "Replaced", read().Title)
			id = holdIDFrom(t, send(parent.WorkspaceID))
			approved, err := f.handlers.ConfirmHold(ctx, parent.WorkspaceID, id)
			require.NoError(t, err)
			require.Equal(t, wf.HoldStatusConfirmed, approved.Status, approved.Error)
			require.Nil(t, read())
		})
	}
}

func TestTaskPlanDeleteRequiresCurrentApproval(t *testing.T) {
	ctx := context.Background()
	svc, repo, parent, child := newWorkspaceSourceAuthorizationFixture(t)
	f := newHoldFixture(t)
	f.handlers.taskSvc = svc
	f.handlers.planService = service.NewPlanService(repo, nil, testLogger(t))
	plan := &models.TaskPlan{TaskID: child.ID, Title: "Proposal", Content: "private draft"}
	require.NoError(t, repo.CreateTaskPlan(ctx, plan))
	send := func() string {
		p := mcpscope.Principal{WorkspaceID: parent.WorkspaceID, CallerTaskID: parent.ID, CallerSessionID: "session", Surface: mcpprofile.SurfaceKanbanTask}
		response, err := f.dispatcher.Dispatch(mcpscope.WithPrincipal(ctx, p), makeWSMessage(t, ws.ActionMCPDeleteTaskPlan, map[string]string{"task_id": child.ID}))
		require.NoError(t, err)
		return holdIDFrom(t, response)
	}
	id := send()
	held, err := f.handlers.workflowSvc.GetHold(ctx, id)
	require.NoError(t, err)
	require.NotContains(t, string(held.Payload), plan.Content)
	plan.Content = "new private draft"
	require.NoError(t, repo.UpdateTaskPlan(ctx, plan))
	stale, err := f.handlers.ConfirmHold(ctx, parent.WorkspaceID, id)
	require.NoError(t, err)
	require.Equal(t, wf.HoldStatusFailed, stale.Status)
	current, err := repo.GetTaskPlan(ctx, child.ID)
	require.NoError(t, err)
	require.Equal(t, plan.Content, current.Content)
	confirmed, err := f.handlers.ConfirmHold(ctx, parent.WorkspaceID, send())
	require.NoError(t, err)
	require.Equal(t, wf.HoldStatusConfirmed, confirmed.Status, confirmed.Error)
	current, err = repo.GetTaskPlan(ctx, child.ID)
	require.NoError(t, err)
	require.Nil(t, current)
}
