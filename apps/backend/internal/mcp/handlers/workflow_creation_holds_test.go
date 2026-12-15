package handlers

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/require"

	mcpprofile "github.com/kandev/kandev/internal/mcp/profile"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	wf "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

func TestWorkflowCreationHold(t *testing.T) {
	ctx := context.Background()
	svc, _, caller, _ := newWorkspaceSourceAuthorizationFixture(t)
	f := newHoldFixture(t)
	f.handlers.taskSvc = svc
	p := mcpscope.Principal{WorkspaceID: caller.WorkspaceID, CallerTaskID: caller.ID, CallerSessionID: "s1", Surface: mcpprofile.SurfaceConfiguration}
	send := func(workspace string) *ws.Message {
		r, err := f.dispatcher.Dispatch(mcpscope.WithPrincipal(ctx, p), makeWSMessage(t, ws.ActionMCPCreateWorkflow, map[string]string{"workspace_id": workspace, "name": "Delivery", "description": "private-notes"}))
		require.NoError(t, err)
		return r
	}
	count := func() int {
		items, err := svc.ListWorkflows(ctx, p.WorkspaceID, true)
		require.NoError(t, err)
		return len(items)
	}
	before := count()
	assertWSError(t, send("foreign"), ws.ErrorCodeForbidden)
	id := holdIDFrom(t, send(p.WorkspaceID))
	require.Equal(t, before, count())
	_, err := f.handlers.CancelHold(ctx, p.WorkspaceID, id)
	require.NoError(t, err)
	require.Equal(t, before, count())
	id = holdIDFrom(t, send(p.WorkspaceID))
	for range 2 {
		hold, err := f.handlers.ConfirmHold(ctx, p.WorkspaceID, id)
		require.NoError(t, err)
		require.Equal(t, wf.HoldStatusConfirmed, hold.Status, hold.Error)
	}
	require.Equal(t, before+1, count())
	require.Contains(t, f.queue.calls[1].Content, "Delivery")
	require.NotContains(t, f.queue.calls[1].Content, "private-notes")
}

func TestWorkflowCreationHoldImportSelection(t *testing.T) {
	ctx := context.Background()
	svc, _, caller, _ := newWorkspaceSourceAuthorizationFixture(t)
	h, provider, _ := setupImportHandlers(t)
	h.taskSvc = svc
	h.messageQueue = &recordingMessageQueuer{}
	h.workflowSvc.SetHoldResolver(h)
	d := ws.NewDispatcher()
	h.RegisterHandlers(d)
	p := mcpscope.Principal{WorkspaceID: caller.WorkspaceID, CallerTaskID: caller.ID, CallerSessionID: "s1", Surface: mcpprofile.SurfaceKanbanTask}
	doc := `version: 1
type: kandev_workflow
workflows:
  - name: Release
    description: private-notes
    steps:
      - name: Deploy
        position: 0
        color: "#3b82f6"
        is_start_step: true
  - name: Archive
    steps:
      - name: Record
        position: 0
        color: "#3b82f6"
        is_start_step: true
`
	send := func() *ws.Message {
		r, err := d.Dispatch(mcpscope.WithPrincipal(ctx, p), makeWSMessage(t, ws.ActionMCPImportWorkflow, map[string]string{"workspace_id": p.WorkspaceID, "document": doc}))
		require.NoError(t, err)
		return r
	}
	id := holdIDFrom(t, send())
	require.Empty(t, provider.workflows)
	held, err := h.workflowSvc.GetHold(ctx, id)
	require.NoError(t, err)
	raw, err := json.Marshal(held)
	require.NoError(t, err)
	require.Contains(t, string(raw), "Release")
	require.Contains(t, string(raw), "Archive")
	require.NotContains(t, string(raw), "private-notes")
	_, err = provider.CreateWorkflow(ctx, p.WorkspaceID, "Release", "manual")
	require.NoError(t, err)
	stale, err := h.ConfirmHold(ctx, p.WorkspaceID, id)
	require.NoError(t, err)
	require.Equal(t, wf.HoldStatusFailed, stale.Status)
	require.Len(t, provider.workflows, 1)
	fresh, err := h.ConfirmHold(ctx, p.WorkspaceID, holdIDFrom(t, send()))
	require.NoError(t, err)
	require.Equal(t, wf.HoldStatusConfirmed, fresh.Status, fresh.Error)
	require.Len(t, provider.workflows, 2)
	require.Equal(t, "Archive", provider.workflows[1].Name)
	var skipped struct {
		Created []string `json:"created"`
		Skipped []string `json:"skipped"`
	}
	require.NoError(t, json.Unmarshal(send().Payload, &skipped))
	require.Empty(t, skipped.Created)
	require.Equal(t, []string{"Release", "Archive"}, skipped.Skipped)
	require.Len(t, provider.workflows, 2)
}
