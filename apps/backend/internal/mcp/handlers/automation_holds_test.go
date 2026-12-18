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
	taskmodels "github.com/kandev/kandev/internal/task/models"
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
			"workspace_id": workspace, "name": "Daily report", "prompt": "private-prompt", "continuation_policy": "reuse_per_pr", "pr_closed_action": "delete",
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
	require.Contains(t, held.Affected, wf.HoldObject{Kind: "automation_field", ID: "pr_closed_action", Name: "delete"})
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

type reviewedAutomationStub struct {
	executorSettingsStub
	saved map[string]json.RawMessage
}

func (s *reviewedAutomationStub) UpdateSettings(_ context.Context, _ settingscatalog.ResourceTarget, changes map[string]json.RawMessage, _ map[string]json.RawMessage) (any, error) {
	s.writes++
	s.saved = changes
	return map[string]any{"updated": true}, nil
}

func TestAutomationHoldPolicies(t *testing.T) {
	f := newHoldFixture(t)
	registry, err := settingscatalog.DefaultRegistry()
	require.NoError(t, err)
	f.handlers.settingsRegistry = registry
	stub := &reviewedAutomationStub{}
	f.handlers.SetSettingsOperations(stub)
	reader := &automationEditStub{parent: automation.Automation{ID: "a", WorkspaceID: "ws-parity", Name: "Daily", ResourceRevision: 1}}
	f.handlers.SetAutomationCreator(reader)
	d := ws.NewDispatcher()
	f.handlers.RegisterHandlers(d)
	p := mcpscope.Principal{WorkspaceID: "ws-parity", CallerTaskID: "task-1", CallerSessionID: "s1", Surface: mcpprofile.SurfaceConfiguration}
	ctx := t.Context()
	changes := map[string]any{"automation.follow_up_prompt": "private-review", "automation.pr_merged_action": "archive", "automation.pr_closed_action": "delete", "automation.retry_policy": map[string]string{"mode": "infinite", "delay_seconds": "10"}}
	send := func() *ws.Message {
		resp, err := d.Dispatch(mcpscope.WithPrincipal(ctx, p), makeWSMessage(t, ws.ActionMCPUpdateSettings, map[string]any{"target": map[string]string{"resource_type": "automation", "resource_id": "a"}, "changes": changes}))
		require.NoError(t, err)
		return resp
	}
	id := holdIDFrom(t, send())
	reader.parent.ResourceRevision++
	stale, err := f.handlers.ConfirmHold(ctx, p.WorkspaceID, id)
	require.NoError(t, err)
	require.Equal(t, wf.HoldStatusFailed, stale.Status)
	id = holdIDFrom(t, send())
	held, err := f.handlers.workflowSvc.GetHold(ctx, id)
	require.NoError(t, err)
	raw, err := json.Marshal(held)
	require.NoError(t, err)
	require.NotContains(t, string(raw), "private-review")
	for field, value := range map[string]string{"pr_closed_action": "delete", "pr_merged_action": "archive", "retry_policy": "infinite"} {
		require.Contains(t, held.Affected, wf.HoldObject{Kind: "automation_field", ID: field, Name: value})
	}
	require.Zero(t, stub.writes)
	for range 2 {
		result, err := f.handlers.ConfirmHold(ctx, p.WorkspaceID, id)
		require.NoError(t, err)
		require.Equal(t, wf.HoldStatusConfirmed, result.Status, result.Error)
	}
	require.Equal(t, 1, stub.writes)
	want, err := json.Marshal(changes)
	require.NoError(t, err)
	got, err := json.Marshal(stub.saved)
	require.NoError(t, err)
	require.JSONEq(t, string(want), string(got))
}

type columnLinkStub struct {
	automationEditStub
	writes []*automation.AddTriggerRequest
}

func (s *columnLinkStub) AddTrigger(_ context.Context, req *automation.AddTriggerRequest) (*automation.AutomationTrigger, error) {
	s.writes = append(s.writes, req)
	return &automation.AutomationTrigger{ID: "linked"}, nil
}

func TestAutomationHoldColumnLink(t *testing.T) {
	ctx := context.Background()
	f := newHoldFixture(t)
	step := f.createStep(t, "Ready")
	f.handlers.workflowSvc.SetWorkflowProvider(&memWorkflowProvider{workflows: []*taskmodels.Workflow{{ID: "wf-parity", WorkspaceID: "ws-parity", Name: "Parity"}}})
	svc, _, _, _ := newWorkspaceSourceAuthorizationFixture(t)
	f.handlers.taskSvc = svc
	s := &columnLinkStub{}
	s.parent = automation.Automation{ID: "a", Name: "Release", WorkspaceID: "ws-parity", WorkflowID: "wf-parity", WorkflowStepID: step, ResourceRevision: 1, TaskMode: automation.TaskModeNormalTask, Prompt: "private-prompt"}
	f.handlers.SetAutomationCreator(s)
	p := mcpscope.Principal{WorkspaceID: s.parent.WorkspaceID, CallerTaskID: "task-1", CallerSessionID: "s1", Surface: mcpprofile.SurfaceConfiguration}
	send := func(workspace string) *ws.Message {
		resp, err := f.dispatcher.Dispatch(mcpscope.WithPrincipal(ctx, p), makeWSMessage(t, "mcp.link_column_automation", map[string]string{"workspace_id": workspace, "automation_id": "a", "workflow_id": "wf-parity", "step_id": step, "label": "Deploy"}))
		require.NoError(t, err)
		return resp
	}
	assertWSError(t, send("other"), ws.ErrorCodeForbidden)
	id := holdIDFrom(t, send(p.WorkspaceID))
	held, err := f.handlers.workflowSvc.GetHold(ctx, id)
	require.NoError(t, err)
	raw, err := json.Marshal(held.Affected)
	require.NoError(t, err)
	require.Contains(t, string(raw), "Ready")
	require.Contains(t, string(raw), "Deploy")
	require.NotContains(t, string(raw), "private-prompt")
	_, err = f.handlers.CancelHold(ctx, p.WorkspaceID, id)
	require.NoError(t, err)
	id = holdIDFrom(t, send(p.WorkspaceID))
	s.parent.ResourceRevision++
	result, err := f.handlers.ConfirmHold(ctx, p.WorkspaceID, id)
	require.NoError(t, err)
	require.Equal(t, wf.HoldStatusFailed, result.Status)
	require.Empty(t, s.writes)
	id = holdIDFrom(t, send(p.WorkspaceID))
	for range 2 {
		result, err = f.handlers.ConfirmHold(ctx, p.WorkspaceID, id)
		require.NoError(t, err)
		require.Equal(t, wf.HoldStatusConfirmed, result.Status)
	}
	require.Len(t, s.writes, 1)
	require.Equal(t, automation.TriggerTypeWorkflowStep, s.writes[0].Type)
	require.Contains(t, string(s.writes[0].Config), `"mode":"manual"`)
	require.Zero(t, s.calls)
}
