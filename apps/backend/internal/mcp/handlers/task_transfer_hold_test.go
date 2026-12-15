package handlers

import (
	"context"
	"encoding/json"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	mcpprofile "github.com/kandev/kandev/internal/mcp/profile"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/task/models"
	wf "github.com/kandev/kandev/internal/workflow/models"
	workflowservice "github.com/kandev/kandev/internal/workflow/service"
	ws "github.com/kandev/kandev/pkg/websocket"
)

func TestTransferConfirmation(t *testing.T) {
	for _, scenario := range []string{"confirm", "cancel", "replacement", "changed task", "wrong workspace"} {
		t.Run(scenario, func(t *testing.T) { checkTransferConfirmation(t, scenario) })
	}
}

func checkTransferConfirmation(t *testing.T, scenario string) {
	t.Helper()
	ctx := context.Background()
	svc, repo, _, steps, db := newTestTaskServiceWithWorkflowDB(t)
	workflow := workflowservice.NewService(steps, testLogger(t))
	t.Cleanup(func() { _ = workflow.Close() })
	h := &Handlers{taskSvc: svc, taskTransferSvc: svc, workflowSvc: workflow, logger: testLogger(t).WithFields(), messageQueue: &recordingMessageQueuer{}}
	d := ws.NewDispatcher()
	h.registerTaskConfigMutationHandlers(&guardedMCPDispatcher{Dispatcher: d, handlers: h})
	for _, key := range []string{"source", "destination"} {
		require.NoError(t, repo.CreateWorkspace(ctx, &models.Workspace{ID: "ws-" + key, Name: "Workspace " + key, OwnerID: "owner"}))
		require.NoError(t, repo.CreateWorkflow(ctx, &models.Workflow{ID: "wf-" + key, WorkspaceID: "ws-" + key, Name: "Board " + key}))
		require.NoError(t, steps.CreateStep(ctx, &wf.WorkflowStep{ID: "step-" + key, WorkflowID: "wf-" + key, Name: "Review"}))
	}
	require.NoError(t, repo.CreateTask(ctx, &models.Task{ID: "task-1", Title: "Move the brief", WorkspaceID: "ws-source", WorkflowID: "wf-source", WorkflowStepID: "step-source"}))
	require.NoError(t, repo.CreateTask(ctx, &models.Task{ID: "config", Title: "Assistant", WorkspaceID: "ws-source", WorkflowID: "wf-source", WorkflowStepID: "step-source"}))
	require.NoError(t, repo.CreateTaskSession(ctx, &models.TaskSession{ID: "session", TaskID: "config", AgentProfileID: "profile", State: models.TaskSessionStateRunning, IsPrimary: true}))
	read := func() *models.Task {
		task, err := repo.GetTask(ctx, "task-1")
		require.NoError(t, err)
		return task
	}
	p := mcpscope.Principal{WorkspaceID: "ws-source", CallerTaskID: "config", CallerSessionID: "session", Surface: mcpprofile.SurfaceConfiguration}
	if scenario == "wrong workspace" {
		p.WorkspaceID = "other"
	}
	msg := transferTaskMessage(t)
	var request taskTransferRequest
	require.NoError(t, json.Unmarshal(msg.Payload, &request))
	request.ExpectedTaskUpdatedAt = read().UpdatedAt.Format(time.RFC3339Nano)
	request.DestinationStepID = ""
	request.DestinationStepName = "Review"
	send := func() *ws.Message {
		response, err := d.Dispatch(mcpscope.WithPrincipal(ctx, p), makeWSMessage(t, ws.ActionMCPTransferTask, request))
		require.NoError(t, err)
		return response
	}
	response := send()
	require.Equal(t, "ws-source", read().WorkspaceID)
	if scenario == "wrong workspace" {
		require.Equal(t, ws.MessageTypeError, response.Type)
		return
	}
	var result struct {
		ID string `json:"hold_id"`
	}
	require.NoError(t, json.Unmarshal(response.Payload, &result))
	require.NotEmpty(t, result.ID, string(response.Payload))
	hold, err := workflow.GetHold(ctx, result.ID)
	require.NoError(t, err)
	require.Equal(t, "Move the brief", hold.Affected[0].Name)
	require.Equal(t, "step-destination", hold.Affected[len(hold.Affected)-1].ID)
	switch scenario {
	case "cancel":
		_, err = h.CancelHold(ctx, p.WorkspaceID, result.ID)
		require.NoError(t, err)
	case "replacement":
		require.NoError(t, steps.DeleteStep(ctx, "step-destination"))
		require.NoError(t, steps.CreateStep(ctx, &wf.WorkflowStep{ID: "replacement", WorkflowID: "wf-destination", Name: "Review"}))
	case "changed task":
		task := read()
		task.Title = "A newer title"
		require.NoError(t, repo.UpdateTask(ctx, task))
	}
	done, err := h.ConfirmHold(ctx, p.WorkspaceID, result.ID)
	require.NoError(t, err)
	if scenario != "confirm" {
		require.Equal(t, "ws-source", read().WorkspaceID)
		if scenario == "cancel" {
			require.Equal(t, wf.HoldStatusCancelled, done.Status)
		} else {
			require.Equal(t, wf.HoldStatusFailed, done.Status)
		}
		return
	}
	require.Equal(t, wf.HoldStatusConfirmed, done.Status, done.Error)
	require.Equal(t, "ws-destination", read().WorkspaceID)
	again, err := h.ConfirmHold(ctx, p.WorkspaceID, result.ID)
	require.NoError(t, err)
	require.Equal(t, wf.HoldStatusConfirmed, again.Status)
	replay := send()
	require.Contains(t, string(replay.Payload), "step-destination")
	var results []string
	require.NoError(t, db.Select(&results, `SELECT result FROM task_transfer_audit WHERE task_id = 'task-1'`))
	require.ElementsMatch(t, []string{"transferred", "idempotent_replay"}, results)
}
