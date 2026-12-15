package handlers

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/require"

	agentcatalog "github.com/kandev/kandev/internal/agent/settings/catalog"
	agentcontroller "github.com/kandev/kandev/internal/agent/settings/controller"
	"github.com/kandev/kandev/internal/agent/settings/models"
	mcpprofile "github.com/kandev/kandev/internal/mcp/profile"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/settingscatalog"
	workflowctrl "github.com/kandev/kandev/internal/workflow/controller"
	wfmodels "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

func TestAssistantProfileReceiptKeepsLaterFieldsAndRechecksPermissions(t *testing.T) {
	h, repo, profiles := newAgentSettingsHandlers(t)
	parity := newHoldFixture(t)
	h.SetConfigDeps(parity.handlers.workflowSvc, profiles, nil)
	ops := &executorSettingsStub{}
	h.SetSettingsOperations(ops)
	registry, err := settingscatalog.DefaultRegistry()
	require.NoError(t, err)
	h.SetSettingsCatalog(registry)
	d := ws.NewDispatcher()
	h.RegisterHandlers(d)
	base := context.Background()
	ctx := mcpscope.WithPrincipal(base, mcpscope.Principal{WorkspaceID: "ws-parity", CallerTaskID: "task-1", CallerSessionID: "s1", Surface: mcpprofile.SurfaceKanbanTask})
	profile := &models.AgentProfile{AgentID: "agent-1", Name: "Reviewer", Model: "old-model", CommandPrefix: "private-prefix"}
	require.NoError(t, repo.CreateAgentProfile(base, profile))
	update := func(model string) {
		resp, callErr := d.Dispatch(ctx, makeWSMessage(t, ws.ActionMCPUpdateAgentProfile, map[string]any{"profile_id": profile.ID, "model": model}))
		require.NoError(t, callErr)
		require.Equal(t, model, decodeAgentProfileResponse(t, resp).Model)
	}
	update("new-model")
	update("new-model")
	list, err := h.workflowSvc.ListChanges(base, "ws-parity", wfmodels.ChangeListOptions{SessionID: "s1"})
	require.NoError(t, err)
	require.Len(t, list, 1)
	first := list[0]
	require.Equal(t, "agent_profile.update", string(first.Kind))
	require.Equal(t, profile.ID, first.ResourceID)
	require.Contains(t, string(first.Before), "old-model")
	require.Contains(t, string(first.After), "new-model")
	raw, err := json.Marshal(first)
	require.NoError(t, err)
	require.NotContains(t, string(raw), "private-prefix")
	ctrl := workflowctrl.NewController(h.workflowSvc)
	ops.denied = true
	_, err = ctrl.UndoChange(base, "ws-parity", first.ID)
	require.Error(t, err)
	ops.denied = false
	update("other-model")
	_, err = ctrl.UndoChange(base, "ws-parity", first.ID)
	var conflict *wfmodels.ChangeConflictError
	require.ErrorAs(t, err, &conflict)
	require.NotNil(t, conflict.Blocking)
	_, err = ctrl.UndoChange(base, "ws-parity", conflict.Blocking.ID)
	require.NoError(t, err)
	name := "Renamed"
	_, err = profiles.UpdateProfile(base, agentcontroller.UpdateProfileRequest{ID: profile.ID, Name: &name})
	require.NoError(t, err)
	_, err = ctrl.UndoChange(base, "ws-parity", first.ID)
	require.NoError(t, err)
	stored, err := repo.GetAgentProfile(base, profile.ID)
	require.NoError(t, err)
	require.Equal(t, "old-model", stored.Model)
	require.Equal(t, name, stored.Name)
	require.Equal(t, "private-prefix", stored.CommandPrefix)
}

func TestAssistantProfileHoldMixedRequest(t *testing.T) {
	h, d, ctx, id, ops, queue := mcpChangeFixture(t)
	const wsID = "ws-parity"
	const private = "launcher-private"
	send := func(action string, payload map[string]any) *ws.Message {
		response, err := d.Dispatch(ctx, makeWSMessage(t, action, payload))
		require.NoError(t, err)
		return response
	}
	fields := map[string]any{"command_prefix": private, "name": "Renamed"}
	direct := func() *ws.Message {
		return send(ws.ActionMCPUpdateAgentProfile, map[string]any{"profile_id": id, "settings": fields})
	}
	generic := func() *ws.Message {
		return send(ws.ActionMCPUpdateSettings, map[string]any{
			"target":  map[string]string{"resource_type": "agent_profile", "resource_id": id},
			"changes": map[string]any{"agent_profile.command_prefix": private, "name": "Renamed"},
		})
	}
	ops.denied = true
	require.Equal(t, ws.MessageTypeError, direct().Type)
	ops.denied = false
	first := holdIDFrom(t, direct())
	second := holdIDFrom(t, generic())
	third := holdIDFrom(t, generic())
	require.Zero(t, ops.writes)
	held, err := h.workflowSvc.GetHold(ctx, first)
	require.NoError(t, err)
	public, err := json.Marshal(held)
	require.NoError(t, err)
	require.Contains(t, string(public), "Reviewer")
	require.Contains(t, string(public), "command_prefix")
	require.NotContains(t, string(public), private)
	confirm := func(key string) wfmodels.HoldStatus {
		result, err := h.ConfirmHold(context.Background(), wsID, key)
		require.NoError(t, err)
		return result.Status
	}
	ops.denied = true
	require.Equal(t, wfmodels.HoldStatusFailed, confirm(third))
	ops.denied = false
	require.Equal(t, wfmodels.HoldStatusConfirmed, confirm(first))
	require.Equal(t, wfmodels.HoldStatusFailed, confirm(second))
	require.Zero(t, ops.writes)
	for _, call := range queue.calls {
		require.NotContains(t, call.Content, private)
	}
	receipts, err := h.workflowSvc.ListChanges(ctx, wsID, wfmodels.ChangeListOptions{})
	require.NoError(t, err)
	require.Empty(t, receipts)
	current, err := h.workflowSvc.GetHold(ctx, holdIDFrom(t, direct()))
	require.NoError(t, err)
	require.Equal(t, "Renamed", current.Affected[0].Name)
}

func TestAssistantProfileHoldForcedDisable(t *testing.T) {
	h, d, ctx, id, ops, _ := mcpChangeFixture(t)
	request := func(enabled bool) *ws.Message {
		response, err := d.Dispatch(ctx, makeWSMessage(t, ws.ActionMCPUpdateSettings, map[string]any{
			"target":  map[string]string{"resource_type": "agent_profile", "resource_id": id},
			"changes": map[string]any{"agent_profile.enabled": enabled}, "options": map[string]bool{"force": true},
		}))
		require.NoError(t, err)
		return response
	}
	held, err := h.workflowSvc.GetHold(ctx, holdIDFrom(t, request(false)))
	require.NoError(t, err)
	require.Contains(t, held.Affected, wfmodels.HoldObject{Kind: "profile_field", ID: "force"})
	require.Zero(t, ops.writes)
	require.Equal(t, ws.MessageTypeResponse, request(true).Type)
	require.Equal(t, 1, ops.writes)
}

// The runtime registry replaces the default profile descriptor. Exercise both
// tools so new routing fields cannot silently take a scalar receipt path.
func TestAssistantProfileRuntimeRoutingHolds(t *testing.T) {
	h, d, ctx, id, ops, _ := mcpChangeFixture(t)
	registry, err := settingscatalog.NewRegistry(agentcatalog.Descriptors())
	require.NoError(t, err)
	h.SetSettingsCatalog(registry)
	for _, tc := range []struct {
		key   string
		value any
	}{
		{"execution_grade", ""}, {"provider_kind", "openai"}, {"provider_base_url", "https://private.invalid"},
		{"provider_api_key_secret_id", "private-key-id"}, {"mcp_selection_mode", "selected"}, {"mcp_selected_servers", []string{"private-server"}},
	} {
		t.Run(tc.key, func(t *testing.T) {
			updates := map[string]any{tc.key: tc.value, "name": "private-name"}
			for _, msg := range []*ws.Message{
				makeWSMessage(t, ws.ActionMCPUpdateAgentProfile, map[string]any{"profile_id": id, "settings": updates}),
				makeWSMessage(t, ws.ActionMCPUpdateSettings, map[string]any{"target": profileTarget(id), "changes": updates}),
			} {
				resp, err := d.Dispatch(ctx, msg)
				require.NoError(t, err)
				held, err := h.workflowSvc.GetHold(ctx, holdIDFrom(t, resp))
				require.NoError(t, err)
				require.Contains(t, held.Affected, wfmodels.HoldObject{Kind: "profile_field", ID: tc.key})
				require.Contains(t, held.Affected, wfmodels.HoldObject{Kind: "profile_field", ID: "name"})
				public, err := json.Marshal(held)
				require.NoError(t, err)
				require.NotContains(t, string(public), "private-")
				require.Zero(t, ops.writes)
				cancelled, err := h.CancelHold(t.Context(), "ws-parity", held.ID)
				require.NoError(t, err)
				require.Equal(t, wfmodels.HoldStatusCancelled, cancelled.Status)
			}
		})
	}
}

func TestAssistantProfileQualifiedRoutingReplay(t *testing.T) {
	h, repo, profiles := newAgentSettingsHandlers(t)
	f := newHoldFixture(t)
	h.SetConfigDeps(f.handlers.workflowSvc, profiles, nil)
	h.messageQueue = f.queue
	h.SetSettingsOperations(&executorSettingsStub{})
	registry, err := settingscatalog.NewRegistry(agentcatalog.Descriptors())
	require.NoError(t, err)
	h.SetSettingsCatalog(registry)
	d := ws.NewDispatcher()
	h.RegisterHandlers(d)
	ctx := mcpscope.WithPrincipal(t.Context(), mcpscope.Principal{WorkspaceID: "ws-parity", CallerTaskID: "task-1", CallerSessionID: "s1", Surface: mcpprofile.SurfaceKanbanTask})
	agent := &models.Agent{Name: "codex-acp", SupportsMCP: true}
	require.NoError(t, repo.CreateAgent(ctx, agent))
	p := &models.AgentProfile{Name: "Reviewer", AgentID: agent.ID, Model: "code"}
	require.NoError(t, repo.CreateAgentProfile(ctx, p))
	send := func(fields map[string]any) *ws.Message {
		resp, err := d.Dispatch(ctx, makeWSMessage(t, ws.ActionMCPUpdateAgentProfile, map[string]any{"profile_id": p.ID, "name": "Renamed", "settings": fields}))
		require.NoError(t, err)
		return resp
	}
	require.Equal(t, ws.MessageTypeError, send(map[string]any{"agent_profile.name": "Other"}).Type)
	require.Equal(t, ws.MessageTypeError, send(map[string]any{"agent_profile.execution_grade": nil}).Type)
	id := holdIDFrom(t, send(map[string]any{
		"agent_profile.model":                      "approved-model",
		"agent_profile.execution_grade":            "fast",
		"agent_profile.provider_kind":              models.ProviderKindOpenAICompatible,
		"agent_profile.provider_base_url":          "https://private.example/v1",
		"agent_profile.provider_api_key_secret_id": "private-key",
		"agent_profile.mcp_selection_mode":         "selected",
		"agent_profile.mcp_selected_servers":       []string{"private-server"},
	}))
	before, err := repo.GetAgentProfile(ctx, p.ID)
	require.NoError(t, err)
	require.Equal(t, "Reviewer", before.Name)
	verifyLaunch := verifyProfileLaunchAfterApproval(t, h, repo, p.ID)
	result, err := h.ConfirmHold(t.Context(), "ws-parity", id)
	require.NoError(t, err)
	require.Equal(t, wfmodels.HoldStatusConfirmed, result.Status)
	after, err := repo.GetAgentProfile(ctx, p.ID)
	require.NoError(t, err)
	require.Equal(t, "Renamed", after.Name)
	require.Equal(t, "fast", after.ExecutionGrade)
	require.Equal(t, models.ProviderKindOpenAICompatible, after.ProviderKind)
	require.Equal(t, "https://private.example/v1", after.ProviderBaseURL)
	require.Equal(t, "private-key", after.ProviderAPIKeySecretID)
	require.Equal(t, "selected", after.MCPSelectionMode)
	require.Equal(t, []string{"private-server"}, after.MCPSelectedServers)
	verifyLaunch()
	for _, call := range f.queue.calls {
		require.NotContains(t, call.Content, "private-")
	}
}
