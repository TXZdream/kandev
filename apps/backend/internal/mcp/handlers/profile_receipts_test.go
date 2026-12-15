package handlers

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/require"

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
