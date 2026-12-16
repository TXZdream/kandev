package handlers

import (
	"context"
	"encoding/json"
	"expvar"
	"net/http"
	"testing"

	"github.com/stretchr/testify/require"

	mcpprofile "github.com/kandev/kandev/internal/mcp/profile"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	workflowctrl "github.com/kandev/kandev/internal/workflow/controller"
	workflowmodels "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

type holdFixture struct {
	handlers   *Handlers
	dispatcher *ws.Dispatcher
	queue      *recordingMessageQueuer
	routes     func(method, path string, want int) []byte
}

func newHoldFixture(t *testing.T) holdFixture {
	t.Helper()
	h, router, _ := setupParitySurfaces(t)
	queue := &recordingMessageQueuer{}
	h.messageQueue = queue
	h.workflowSvc.SetHoldResolver(h)
	dispatcher := ws.NewDispatcher()
	h.RegisterHandlers(dispatcher)
	return holdFixture{
		handlers: h, dispatcher: dispatcher, queue: queue,
		routes: func(method, path string, want int) []byte {
			return parityHTTPJSON(t, router, method, path, map[string]string{}, want)
		},
	}
}

func (f holdFixture) createStep(t *testing.T, name string) string {
	t.Helper()
	resp, err := f.handlers.workflowCtrl.CreateStep(context.Background(),
		workflowctrl.CreateStepRequest{WorkflowID: "wf-parity", Name: name})
	require.NoError(t, err)
	return resp.Step.ID
}

func (f holdFixture) deleteStepAs(t *testing.T, surface mcpprofile.Surface, stepID string) *ws.Message {
	t.Helper()
	ctx := mcpscope.WithPrincipal(context.Background(), mcpscope.Principal{
		WorkspaceID: "ws-parity", CallerTaskID: "task-1", CallerSessionID: "session-1", Surface: surface,
	})
	response, err := f.dispatcher.Dispatch(ctx, makeWSMessage(t, ws.ActionMCPDeleteWorkflowStep, map[string]interface{}{"step_id": stepID}))
	require.NoError(t, err)
	return response
}

func (f holdFixture) stepExists(stepID string) bool {
	step, err := f.handlers.workflowSvc.GetStep(context.Background(), stepID)
	return err == nil && step != nil
}

func holdIDFrom(t *testing.T, response *ws.Message) string {
	t.Helper()
	var payload struct {
		Status string `json:"status"`
		HoldID string `json:"hold_id"`
	}
	require.NoError(t, json.Unmarshal(response.Payload, &payload))
	require.Equal(t, "awaiting_user_confirmation", payload.Status)
	return payload.HoldID
}

func holdFromBody(t *testing.T, body []byte) workflowmodels.AssistantHold {
	t.Helper()
	var resp struct {
		Hold workflowmodels.AssistantHold `json:"hold"`
	}
	require.NoError(t, json.Unmarshal(body, &resp))
	return resp.Hold
}

// @covers AC-TASKS-COMMAND-CENTER-001.6
func TestIrreversibleActionWaitsForConfirmationAndRunsOnce(t *testing.T) {
	f := newHoldFixture(t)
	const label = "tool=" + ws.ActionMCPDeleteWorkflowStep + ";outcome=confirmed"
	before := journalMetric(t, "assistant_hold_total", label)
	timings := journalMetric(t, "assistant_hold_confirmation_seconds", "count")
	stepID := f.createStep(t, "Review")

	holdID := holdIDFrom(t, f.deleteStepAs(t, mcpprofile.SurfaceKanbanTask, stepID))
	require.True(t, f.stepExists(stepID), "a held delete must not run before confirmation")

	var listed struct {
		Holds []workflowmodels.AssistantHold `json:"holds"`
	}
	require.NoError(t, json.Unmarshal(f.routes(http.MethodGet, "/api/v1/workspaces/ws-parity/holds?status=held", http.StatusOK), &listed))
	require.Len(t, listed.Holds, 1)
	require.Equal(t, "Delete workflow step", listed.Holds[0].Summary)
	require.Equal(t, []workflowmodels.HoldObject{{Kind: "workflow_step", ID: stepID, Name: "Review"}}, listed.Holds[0].Affected)

	confirmPath := "/api/v1/workspaces/ws-parity/holds/" + holdID + "/confirm"
	confirmed := holdFromBody(t, f.routes(http.MethodPost, confirmPath, http.StatusOK))
	require.Equal(t, workflowmodels.HoldStatusConfirmed, confirmed.Status)
	require.False(t, f.stepExists(stepID))

	again := holdFromBody(t, f.routes(http.MethodPost, confirmPath, http.StatusOK))
	require.Equal(t, workflowmodels.HoldStatusConfirmed, again.Status)
	require.Equal(t, before+1, journalMetric(t, "assistant_hold_total", label))
	require.Equal(t, timings+1, journalMetric(t, "assistant_hold_confirmation_seconds", "count"))
	require.Len(t, f.queue.calls, 1, "a second confirm must not execute or deliver again")
	require.Equal(t, "session-1", f.queue.calls[0].SessionID)
	require.Contains(t, f.queue.calls[0].Content, `The user confirmed: Delete workflow step "Review"`)

	f.routes(http.MethodPost, "/api/v1/workspaces/other/holds/"+holdID+"/confirm", http.StatusNotFound)
}

// @covers AC-TASKS-COMMAND-CENTER-001.6
func TestCancelledHoldTellsTheAgentAndKeepsTheObject(t *testing.T) {
	f := newHoldFixture(t)
	stepID := f.createStep(t, "Keep me")
	holdID := holdIDFrom(t, f.deleteStepAs(t, mcpprofile.SurfaceConfiguration, stepID))

	cancelled := holdFromBody(t, f.routes(http.MethodPost, "/api/v1/workspaces/ws-parity/holds/"+holdID+"/cancel", http.StatusOK))
	require.Equal(t, workflowmodels.HoldStatusCancelled, cancelled.Status)
	stored, err := f.handlers.workflowSvc.GetHold(context.Background(), holdID)
	require.NoError(t, err)
	require.JSONEq(t, "{}", string(stored.Payload))
	require.True(t, f.stepExists(stepID))
	require.Len(t, f.queue.calls, 1)
	require.Contains(t, f.queue.calls[0].Content, "The user cancelled")

	confirmed := holdFromBody(t, f.routes(http.MethodPost, "/api/v1/workspaces/ws-parity/holds/"+holdID+"/confirm", http.StatusOK))
	require.Equal(t, workflowmodels.HoldStatusCancelled, confirmed.Status, "a cancelled hold cannot be confirmed later")
	require.True(t, f.stepExists(stepID))
}

func TestUnattendedSurfacesRunIrreversibleActionsDirectly(t *testing.T) {
	f := newHoldFixture(t)
	stepID := f.createStep(t, "Automated")
	response := f.deleteStepAs(t, mcpprofile.SurfaceExternal, stepID)
	require.Equal(t, ws.MessageTypeResponse, response.Type)
	require.False(t, f.stepExists(stepID))
}

func TestUnclassedActionFailsRegistration(t *testing.T) {
	d := &guardedMCPDispatcher{Dispatcher: ws.NewDispatcher(), handlers: &Handlers{}}
	require.Panics(t, func() {
		d.RegisterFunc("mcp.unclassed_tool", func(context.Context, *ws.Message) (*ws.Message, error) { return nil, nil })
	})
}

// @covers AC-TASKS-COMMAND-CENTER-001.6
func TestConfirmedActionSurvivesClientDisconnect(t *testing.T) {
	f := newHoldFixture(t)
	stepID := f.createStep(t, "Deliver")
	id := holdIDFrom(t, f.deleteStepAs(t, mcpprofile.SurfaceKanbanTask, stepID))
	ctx, disconnect := context.WithCancel(t.Context())
	defer disconnect()
	dispatch := ws.NewDispatcher()
	dispatch.RegisterFunc(ws.ActionMCPDeleteWorkflowStep, func(call context.Context, msg *ws.Message) (*ws.Message, error) {
		disconnect()
		return f.dispatcher.Dispatch(call, msg)
	})
	f.handlers.holdDispatcher = dispatch
	done, err := f.handlers.ConfirmHold(ctx, "ws-parity", id)
	require.False(t, f.stepExists(stepID))
	require.NoError(t, err)
	require.Equal(t, workflowmodels.HoldStatusConfirmed, done.Status)
	again, err := f.handlers.ConfirmHold(t.Context(), "ws-parity", id)
	require.NoError(t, err)
	require.Equal(t, workflowmodels.HoldStatusConfirmed, again.Status)
	require.JSONEq(t, "{}", string(again.Payload))
	require.Len(t, f.queue.calls, 1)
}

func journalMetric(t *testing.T, name, key string) int64 {
	t.Helper()
	counter, ok := expvar.Get(name).(*expvar.Map)
	require.True(t, ok, name)
	if value := counter.Get(key); value != nil {
		return value.(*expvar.Int).Value()
	}
	return 0
}
