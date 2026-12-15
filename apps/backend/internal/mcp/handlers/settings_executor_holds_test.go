package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"testing"

	mcpprofile "github.com/kandev/kandev/internal/mcp/profile"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/settingscatalog"
	"github.com/kandev/kandev/internal/task/models"
	"github.com/kandev/kandev/internal/task/service"
	workflowmodels "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
	"github.com/stretchr/testify/require"
)

type executorSettingsStub struct {
	settingsResourceListStub
	denied bool
	writes int
}

func (s *executorSettingsStub) AuthorizeSettingsMutation(context.Context, settingscatalog.ResourceTarget, map[string]json.RawMessage) error {
	if s.denied {
		return errors.New("forbidden")
	}
	return nil
}
func (s *executorSettingsStub) UpdateSettings(context.Context, settingscatalog.ResourceTarget, map[string]json.RawMessage, map[string]json.RawMessage) (any, error) {
	s.writes++
	return map[string]any{"updated": true}, nil
}

func TestExecutorProfileHoldGenericSettings(t *testing.T) {
	h := newHoldFixture(t).handlers
	h.taskSvc, _ = newTestTaskService(t)
	registry, err := settingscatalog.DefaultRegistry()
	require.NoError(t, err)
	h.settingsRegistry = registry
	stub := &executorSettingsStub{}
	h.SetSettingsOperations(stub)
	d := ws.NewDispatcher()
	h.RegisterHandlers(d)
	ctx := mcpscope.WithPrincipal(context.Background(), mcpscope.Principal{WorkspaceID: "ws-parity", CallerTaskID: "task-1", CallerSessionID: "s1", Surface: mcpprofile.SurfaceKanbanTask})
	ex, err := h.taskSvc.CreateExecutor(ctx, &service.CreateExecutorRequest{Name: "Docker", Type: models.ExecutorTypeLocalDocker, Status: models.ExecutorStatusActive, Resumable: true})
	require.NoError(t, err)
	profile, err := h.taskSvc.CreateExecutorProfile(ctx, &service.CreateExecutorProfileRequest{ExecutorID: ex.ID, Name: "Builder"})
	require.NoError(t, err)
	for _, target := range []struct{ kind, id string }{{"executor", ex.ID}, {"executor_profile", profile.ID}} {
		msg := makeWSMessage(t, ws.ActionMCPUpdateSettings, map[string]any{"target": map[string]string{"resource_type": target.kind, "resource_id": target.id}, "changes": map[string]any{target.kind + ".name": "Updated", target.kind + ".owner_user_id": nil}})
		stub.denied = true
		response, err := d.Dispatch(ctx, msg)
		require.NoError(t, err)
		require.Equal(t, ws.MessageTypeError, response.Type)
		stub.denied = false
		before := stub.writes
		response, err = d.Dispatch(ctx, msg)
		require.NoError(t, err)
		id := holdIDFrom(t, response)
		require.Equal(t, before, stub.writes)
		result, err := h.ConfirmHold(context.Background(), "ws-parity", id)
		require.NoError(t, err)
		require.Equal(t, workflowmodels.HoldStatusConfirmed, result.Status, result.Error)
		require.Equal(t, before+1, stub.writes)
		require.Equal(t, target.kind, result.Affected[0].Kind)
		require.Equal(t, "Updated", result.Affected[1].Name)
		require.Contains(t, result.Affected, workflowmodels.HoldObject{Kind: "executor_field", ID: "owner_user_id", Name: "shared"})
	}
}
