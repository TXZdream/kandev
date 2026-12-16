package handlers

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/kandev/kandev/internal/agent/settings/models"
	"github.com/kandev/kandev/internal/agent/settings/store"
	mcpprofile "github.com/kandev/kandev/internal/mcp/profile"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/settingscatalog"
	workflowctrl "github.com/kandev/kandev/internal/workflow/controller"
	wfmodels "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

type agentFixture struct {
	h     *Handlers
	repo  store.Repository
	agent *models.Agent
	ops   *executorSettingsStub
	queue *recordingMessageQueuer
	send  func(string, map[string]any) *ws.Message
}

func newAgentFixture(t *testing.T) agentFixture {
	t.Helper()
	h, repo, ctrl := newAgentSettingsHandlers(t)
	f := newHoldFixture(t)
	h.SetConfigDeps(f.handlers.workflowSvc, ctrl, nil)
	h.messageQueue = f.queue
	ops := &executorSettingsStub{}
	h.SetSettingsOperations(ops)
	registry, err := settingscatalog.DefaultRegistry()
	require.NoError(t, err)
	h.SetSettingsCatalog(registry)
	d := ws.NewDispatcher()
	h.RegisterHandlers(d)
	ctx := mcpscope.WithPrincipal(context.Background(), mcpscope.Principal{WorkspaceID: "ws-parity", CallerTaskID: "task-1", CallerSessionID: "s1", Surface: mcpprofile.SurfaceKanbanTask})
	agent := &models.Agent{Name: "codex-acp", MCPConfigPath: "original"}
	require.NoError(t, repo.CreateAgent(ctx, agent))
	return agentFixture{h, repo, agent, ops, f.queue, func(action string, args map[string]any) *ws.Message {
		response, err := d.Dispatch(ctx, makeWSMessage(t, action, args))
		require.NoError(t, err)
		return response
	}}
}

func TestAgentCreateProfileHold(t *testing.T) {
	f := newAgentFixture(t)
	ctx := context.Background()
	create := func() *ws.Message {
		return f.send(ws.ActionMCPCreateAgentProfile, map[string]any{"agent_id": f.agent.ID, "name": "Reviewer", "settings": map[string]any{"command_prefix": "private-launcher", "auto_approve": true}})
	}
	first := holdIDFrom(t, create())
	second := holdIDFrom(t, create())
	profiles, err := f.repo.ListAgentProfiles(ctx, f.agent.ID)
	require.NoError(t, err)
	require.Empty(t, profiles)
	hold, err := f.h.workflowSvc.GetHold(ctx, first)
	require.NoError(t, err)
	raw, err := json.Marshal(hold)
	require.NoError(t, err)
	require.Contains(t, string(raw), "Reviewer")
	require.Contains(t, string(raw), "codex-acp")
	require.NotContains(t, string(raw), "private-launcher")
	f.ops.denied = true
	result, err := f.h.ConfirmHold(ctx, "ws-parity", second)
	require.NoError(t, err)
	require.Equal(t, wfmodels.HoldStatusFailed, result.Status)
	f.ops.denied = false
	for range 2 {
		result, err = f.h.ConfirmHold(ctx, "ws-parity", first)
		require.NoError(t, err)
		require.Equal(t, wfmodels.HoldStatusConfirmed, result.Status, result.Error)
	}
	profiles, err = f.repo.ListAgentProfiles(ctx, f.agent.ID)
	require.NoError(t, err)
	require.Len(t, profiles, 1)
	require.True(t, profiles[0].AutoApprove)
	require.Equal(t, "private-launcher", profiles[0].CommandPrefix)
	for _, call := range f.queue.calls {
		require.NotContains(t, call.Content, "private-launcher")
	}
}

func TestAgentMCPPathHoldAndSwitchUndo(t *testing.T) {
	f := newAgentFixture(t)
	ctx := context.Background()
	update := func() *ws.Message {
		return f.send(ws.ActionMCPUpdateAgent, map[string]any{"agent_id": f.agent.ID, "supports_mcp": true, "mcp_config_path": "private-path"})
	}
	id := holdIDFrom(t, update())
	other := holdIDFrom(t, f.send(ws.ActionMCPUpdateSettings, map[string]any{"target": map[string]string{"resource_type": "agent", "resource_id": f.agent.ID}, "changes": map[string]any{"agent.mcp_config_path": nil}}))
	require.Zero(t, f.ops.writes)
	current, err := f.repo.GetAgent(ctx, f.agent.ID)
	require.NoError(t, err)
	require.False(t, current.SupportsMCP)
	require.Equal(t, "original", current.MCPConfigPath)
	result, err := f.h.ConfirmHold(ctx, "ws-parity", id)
	require.NoError(t, err)
	require.Equal(t, wfmodels.HoldStatusConfirmed, result.Status, result.Error)
	require.NotContains(t, f.queue.calls[0].Content, "private-path")
	stale, err := f.h.ConfirmHold(ctx, "ws-parity", other)
	require.NoError(t, err)
	require.Equal(t, wfmodels.HoldStatusFailed, stale.Status)
	require.Zero(t, f.ops.writes)
	toggle := func() *ws.Message {
		return f.send(ws.ActionMCPUpdateAgent, map[string]any{"agent_id": f.agent.ID, "supports_mcp": false})
	}
	require.Equal(t, ws.MessageTypeResponse, toggle().Type)
	changes, err := f.h.workflowSvc.ListChanges(ctx, "ws-parity", wfmodels.ChangeListOptions{})
	require.NoError(t, err)
	require.Len(t, changes, 1)
	require.NotContains(t, string(changes[0].Before), "private-path")
	undo := workflowctrl.NewController(f.h.workflowSvc)
	f.ops.denied = true
	_, err = undo.UndoChange(ctx, "ws-parity", changes[0].ID)
	require.Error(t, err)
	f.ops.denied = false
	_, err = undo.UndoChange(ctx, "ws-parity", changes[0].ID)
	require.NoError(t, err)
	current, err = f.repo.GetAgent(ctx, f.agent.ID)
	require.NoError(t, err)
	require.True(t, current.SupportsMCP)
	require.Equal(t, "private-path", current.MCPConfigPath)
	clear := holdIDFrom(t, f.send(ws.ActionMCPUpdateAgent, map[string]any{"agent_id": f.agent.ID, "mcp_config_path": nil}))
	current, err = f.repo.GetAgent(ctx, f.agent.ID)
	require.NoError(t, err)
	require.Equal(t, "private-path", current.MCPConfigPath)
	result, err = f.h.ConfirmHold(ctx, "ws-parity", clear)
	require.NoError(t, err)
	require.Equal(t, wfmodels.HoldStatusConfirmed, result.Status, result.Error)
	current, err = f.repo.GetAgent(ctx, f.agent.ID)
	require.NoError(t, err)
	require.Empty(t, current.MCPConfigPath)
}
