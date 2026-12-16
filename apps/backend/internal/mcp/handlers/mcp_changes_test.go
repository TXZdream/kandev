package handlers

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/kandev/kandev/internal/agent/mcpconfig"
	"github.com/kandev/kandev/internal/agent/settings/models"
	mcpprofile "github.com/kandev/kandev/internal/mcp/profile"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/settingscatalog"
	workflowctrl "github.com/kandev/kandev/internal/workflow/controller"
	wfmodels "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
	"github.com/stretchr/testify/require"
)

func mcpChangeFixture(t *testing.T) (*Handlers, *ws.Dispatcher, context.Context, string, *executorSettingsStub, *recordingMessageQueuer) {
	t.Helper()
	h, repo, profiles := newAgentSettingsHandlers(t)
	f := newHoldFixture(t)
	h.SetConfigDeps(f.handlers.workflowSvc, profiles, mcpconfig.NewService(repo))
	h.messageQueue = f.queue
	ops := &executorSettingsStub{}
	h.SetSettingsOperations(ops)
	registry, err := settingscatalog.DefaultRegistry()
	require.NoError(t, err)
	h.SetSettingsCatalog(registry)
	d := ws.NewDispatcher()
	h.RegisterHandlers(d)
	ctx := mcpscope.WithPrincipal(context.Background(), mcpscope.Principal{WorkspaceID: "ws-parity", CallerTaskID: "task-1", CallerSessionID: "s1", Surface: mcpprofile.SurfaceKanbanTask})
	agent := &models.Agent{Name: "mcp-agent", SupportsMCP: true}
	require.NoError(t, repo.CreateAgent(ctx, agent))
	profile := &models.AgentProfile{Name: "Reviewer", AgentID: agent.ID}
	require.NoError(t, repo.CreateAgentProfile(ctx, profile))
	return h, d, ctx, profile.ID, ops, f.queue
}

func TestMCPServerHoldProtectsPrivateValuesAndRejectsStaleApproval(t *testing.T) {
	h, d, ctx, id, ops, queue := mcpChangeFixture(t)
	const wsID = "ws-parity"
	const private = "sensitive-command"
	request := func() *ws.Message {
		response, err := d.Dispatch(ctx, makeWSMessage(t, ws.ActionMCPUpdateMcpConfig, map[string]any{
			"profile_id": id, "enabled": true, "servers": map[string]any{"reports": map[string]any{"command": private}},
		}))
		require.NoError(t, err)
		return response
	}
	ops.denied = true
	require.Equal(t, ws.MessageTypeError, request().Type)
	ops.denied = false
	first := holdIDFrom(t, request())
	second := holdIDFrom(t, request())
	current, err := h.mcpConfigSvc.GetConfigByProfileID(ctx, id)
	require.NoError(t, err)
	require.Empty(t, current.Servers)
	held, err := h.workflowSvc.GetHold(ctx, first)
	require.NoError(t, err)
	public, err := json.Marshal(held)
	require.NoError(t, err)
	require.Contains(t, string(public), "Reviewer")
	require.Contains(t, string(public), "reports")
	require.NotContains(t, string(public), private)
	result, err := h.ConfirmHold(context.Background(), wsID, first)
	require.NoError(t, err)
	require.Equal(t, wfmodels.HoldStatusConfirmed, result.Status, result.Error)
	require.NotContains(t, queue.calls[0].Content, private)
	require.JSONEq(t, "{}", string(result.Payload))
	require.NotEmpty(t, result.Affected)
	saved, err := h.mcpConfigSvc.GetConfigByProfileID(ctx, id)
	require.NoError(t, err)
	require.True(t, saved.Enabled)
	require.Equal(t, private, saved.Servers["reports"].Command)
	inventory, err := d.Dispatch(ctx, makeWSMessage(t, ws.ActionMCPGetMcpConfig, map[string]string{"profile_id": id}))
	require.NoError(t, err)
	require.Contains(t, string(inventory.Payload), "reports")
	require.NotContains(t, string(inventory.Payload), private)
	var summary struct {
		Servers json.RawMessage `json:"servers"`
	}
	require.NoError(t, json.Unmarshal(inventory.Payload, &summary))
	invalid, err := d.Dispatch(ctx, makeWSMessage(t, ws.ActionMCPUpdateMcpConfig, map[string]any{"profile_id": id, "servers": summary.Servers}))
	require.NoError(t, err)
	assertWSError(t, invalid, ws.ErrorCodeValidation)
	stale, err := h.ConfirmHold(context.Background(), wsID, second)
	require.NoError(t, err)
	require.Equal(t, wfmodels.HoldStatusFailed, stale.Status)
	require.JSONEq(t, "{}", string(stale.Payload))
	response, err := d.Dispatch(ctx, makeWSMessage(t, ws.ActionMCPUpdateSettings, map[string]any{
		"target":  map[string]string{"resource_type": "agent_profile_mcp", "resource_id": id},
		"changes": map[string]any{"agent_profile_mcp.servers": map[string]any{}},
	}))
	require.NoError(t, err)
	removal, err := h.workflowSvc.GetHold(ctx, holdIDFrom(t, response))
	require.NoError(t, err)
	require.Contains(t, removal.Affected, wfmodels.HoldObject{Kind: "mcp_remove", ID: "reports"})
	ops.denied = true
	result, err = h.ConfirmHold(context.Background(), wsID, removal.ID)
	require.NoError(t, err)
	require.Equal(t, wfmodels.HoldStatusFailed, result.Status)
	require.Zero(t, ops.writes)
}

func TestMCPEnabledReceiptUndo(t *testing.T) {
	h, d, ctx, id, _, _ := mcpChangeFixture(t)
	response, err := d.Dispatch(ctx, makeWSMessage(t, ws.ActionMCPUpdateMcpConfig, map[string]any{"profile_id": id, "enabled": true}))
	require.NoError(t, err)
	require.Equal(t, ws.MessageTypeResponse, response.Type)
	changes, err := h.workflowSvc.ListChanges(ctx, "ws-parity", wfmodels.ChangeListOptions{SessionID: "s1"})
	require.NoError(t, err)
	require.Len(t, changes, 1)
	require.Equal(t, "agent_profile_mcp.enabled", string(changes[0].Kind))
	ctrl := workflowctrl.NewController(h.workflowSvc)
	_, err = ctrl.UndoChange(context.Background(), "ws-parity", changes[0].ID)
	require.NoError(t, err)
	saved, err := h.mcpConfigSvc.GetConfigByProfileID(ctx, id)
	require.NoError(t, err)
	require.False(t, saved.Enabled)
}
