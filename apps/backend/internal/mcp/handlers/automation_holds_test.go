package handlers

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/kandev/kandev/internal/automation"
	mcpprofile "github.com/kandev/kandev/internal/mcp/profile"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/settingscatalog"
	wf "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

func TestAutomationHoldCreation(t *testing.T) {
	ctx := context.Background()
	f := newHoldFixture(t)
	svc, _, caller, _ := newWorkspaceSourceAuthorizationFixture(t)
	f.handlers.taskSvc = svc
	creator := &automationCreatorStub{saved: &automation.Automation{ID: "daily-id", Name: "Daily report", WebhookSecret: "private-secret", Prompt: "private-prompt"}}
	f.handlers.SetAutomationCreator(creator)
	p := mcpscope.Principal{WorkspaceID: caller.WorkspaceID, CallerTaskID: caller.ID, CallerSessionID: "session-1", Surface: mcpprofile.SurfaceConfiguration}
	send := func(workspace string) *ws.Message {
		resp, err := f.dispatcher.Dispatch(mcpscope.WithPrincipal(ctx, p), makeWSMessage(t, ws.ActionMCPCreateAutomation, map[string]any{
			"workspace_id": workspace, "name": "Daily report", "prompt": "private-prompt",
			"triggers": []any{map[string]any{"type": "webhook", "enabled": true, "config": map[string]string{"dedup_key": "private-config"}}},
		}))
		require.NoError(t, err)
		return resp
	}
	assertWSError(t, send("foreign"), ws.ErrorCodeForbidden)
	id := holdIDFrom(t, send(p.WorkspaceID))
	held, err := f.handlers.workflowSvc.GetHold(ctx, id)
	require.NoError(t, err)
	raw, err := json.Marshal(held)
	require.NoError(t, err)
	require.Contains(t, string(raw), "Daily report")
	require.Contains(t, string(raw), "webhook")
	require.NotContains(t, string(raw), "private-")
	_, err = f.handlers.CancelHold(ctx, p.WorkspaceID, id)
	require.NoError(t, err)
	require.Zero(t, creator.calls)
	id = holdIDFrom(t, send(p.WorkspaceID))
	for range 2 {
		result, err := f.handlers.ConfirmHold(ctx, p.WorkspaceID, id)
		require.NoError(t, err)
		require.Equal(t, wf.HoldStatusConfirmed, result.Status)
	}
	require.Equal(t, 1, creator.calls)
	require.Len(t, f.queue.calls, 2)
	require.Contains(t, f.queue.calls[1].Content, "daily-id")
	require.NotContains(t, f.queue.calls[1].Content, "private-")
}

type automationEditStub struct {
	automationCreatorStub
	parent  automation.Automation
	trigger automation.AutomationTrigger
}

func (s *automationEditStub) GetAutomation(context.Context, string) (*automation.Automation, error) {
	return &s.parent, nil
}
func (s *automationEditStub) GetTrigger(context.Context, string) (*automation.AutomationTrigger, error) {
	return &s.trigger, nil
}

func TestAutomationHoldSettings(t *testing.T) {
	f := newHoldFixture(t)
	registry, err := settingscatalog.DefaultRegistry()
	require.NoError(t, err)
	f.handlers.settingsRegistry = registry
	stub := &executorSettingsStub{}
	f.handlers.SetSettingsOperations(stub)
	reader := &automationEditStub{parent: automation.Automation{ID: "a", WorkspaceID: "ws-parity", Name: "Daily", ResourceRevision: 1}, trigger: automation.AutomationTrigger{ID: "tr", AutomationID: "a", Type: automation.TriggerTypeWebhook}}
	f.handlers.SetAutomationCreator(reader)
	d := ws.NewDispatcher()
	f.handlers.RegisterHandlers(d)
	p := mcpscope.Principal{WorkspaceID: "ws-parity", CallerTaskID: "task-1", CallerSessionID: "s1", Surface: mcpprofile.SurfaceKanbanTask}
	ctx := context.Background()
	send := func() *ws.Message {
		resp, err := d.Dispatch(mcpscope.WithPrincipal(ctx, p), makeWSMessage(t, ws.ActionMCPUpdateSettings, map[string]any{"target": map[string]string{"resource_type": "automation_trigger", "resource_id": "tr", "workspace_id": p.WorkspaceID}, "changes": map[string]any{"enabled": true, "config": map[string]string{"key": "private-config"}}}))
		require.NoError(t, err)
		return resp
	}
	reader.parent.WorkspaceID = "foreign"
	assertWSError(t, send(), ws.ErrorCodeForbidden)
	reader.parent.WorkspaceID = p.WorkspaceID
	for _, change := range []func(){func() { reader.parent.ResourceRevision++ }, func() { reader.trigger.TriggerRevision++ }, func() { stub.denied = true }} {
		id := holdIDFrom(t, send())
		change()
		result, err := f.handlers.ConfirmHold(ctx, p.WorkspaceID, id)
		require.NoError(t, err)
		require.Equal(t, wf.HoldStatusFailed, result.Status)
		require.Zero(t, stub.writes)
		stub.denied = false
	}
	id := holdIDFrom(t, send())
	result, err := f.handlers.ConfirmHold(ctx, p.WorkspaceID, id)
	require.NoError(t, err)
	require.Equal(t, wf.HoldStatusConfirmed, result.Status, result.Error)
	require.Equal(t, 1, stub.writes)
	raw, err := json.Marshal(result)
	require.NoError(t, err)
	require.NotContains(t, string(raw), "private-config")
	require.Contains(t, string(raw), "enabled")
}
