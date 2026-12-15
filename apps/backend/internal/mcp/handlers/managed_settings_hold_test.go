package handlers

import (
	"context"
	"encoding/json"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	mcpprofile "github.com/kandev/kandev/internal/mcp/profile"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/settingscatalog"
	"github.com/kandev/kandev/internal/settingscatalog/review"
	wf "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

type managedStub struct {
	executorSettingsStub
	state review.State
}

func (s *managedStub) ReadManagedSetting(context.Context, settingscatalog.ResourceTarget) (review.State, error) {
	return s.state, nil
}

func TestManagedSettingsHold(t *testing.T) {
	cases := []struct {
		kind    string
		changes map[string]any
		options map[string]bool
	}{
		{"utility_agent", map[string]any{"name": "private-label", "prompt": "private-instructions", "enabled": true}, nil},
		{"editor", map[string]any{"config": map[string]string{"command": "private-command"}, "enabled": false}, nil},
		{"notification_provider", map[string]any{"config": map[string]string{"url": "private-url"}, "events": []string{"private-event"}}, nil},
		{"runtime_flag", map[string]any{"override": nil}, nil},
		{"storage_maintenance", map[string]any{"docker.build_cache_enabled": true, "orphan_grace_hours": 24, "storage_maintenance.go_cache.allow_cleanup_while_busy": true, "temporary_artifacts.enabled": false}, map[string]bool{"confirm_dedicated_docker": true}},
	}
	for _, tc := range cases {
		t.Run(tc.kind, func(t *testing.T) {
			ctx := context.Background()
			f := newHoldFixture(t)
			reg, err := settingscatalog.DefaultRegistry()
			require.NoError(t, err)
			f.handlers.settingsRegistry = reg
			p := mcpscope.Principal{WorkspaceID: "ws-parity", CallerTaskID: "task-1", CallerSessionID: "s1", Surface: mcpprofile.SurfaceKanbanTask}
			stub := &managedStub{state: review.State{Kind: tc.kind, ID: "row", Name: "Existing", Version: time.Now().UTC()}}
			f.handlers.SetSettingsOperations(stub)
			d := ws.NewDispatcher()
			f.handlers.RegisterHandlers(d)
			target := map[string]string{"resource_type": tc.kind, "resource_id": "row"}
			if tc.kind == "storage_maintenance" {
				delete(target, "resource_id")
				stub.state.ID = tc.kind
			}
			send := func() *ws.Message {
				req := map[string]any{"target": target, "changes": tc.changes, "options": tc.options}
				r, err := d.Dispatch(mcpscope.WithPrincipal(ctx, p), makeWSMessage(t, ws.ActionMCPUpdateSettings, req))
				require.NoError(t, err)
				return r
			}
			stub.denied = true
			assertWSError(t, send(), ws.ErrorCodeForbidden)
			stub.denied = false
			id := holdIDFrom(t, send())
			held, err := f.handlers.workflowSvc.GetHold(ctx, id)
			require.NoError(t, err)
			raw, err := json.Marshal(held)
			require.NoError(t, err)
			require.NotContains(t, string(raw), "private-")
			require.Contains(t, string(raw), tc.kind)
			if tc.kind == "storage_maintenance" {
				require.Contains(t, string(raw), "confirm_dedicated_docker")
				require.Contains(t, string(raw), "24")
				require.Contains(t, held.Affected, wf.HoldObject{Kind: "managed_field", ID: "go_cache.allow_cleanup_while_busy", Name: "true"})
				require.Contains(t, held.Affected, wf.HoldObject{Kind: "managed_field", ID: "temporary_artifacts.enabled", Name: "false"})
			}
			stub.state.Digest[0]++
			stale, err := f.handlers.ConfirmHold(ctx, p.WorkspaceID, id)
			require.NoError(t, err)
			require.Equal(t, wf.HoldStatusFailed, stale.Status)
			require.Zero(t, stub.writes)
			checkManagedReplay(t, f.handlers, stub, send, p.WorkspaceID)
		})
	}
}

func checkManagedReplay(t *testing.T, h *Handlers, stub *managedStub, send func() *ws.Message, workspace string) {
	ctx := context.Background()
	id := holdIDFrom(t, send())
	stub.denied = true
	denied, err := h.ConfirmHold(ctx, workspace, id)
	require.NoError(t, err)
	require.Equal(t, wf.HoldStatusFailed, denied.Status)
	require.Zero(t, stub.writes)
	stub.denied = false
	id = holdIDFrom(t, send())
	for range 2 {
		result, err := h.ConfirmHold(ctx, workspace, id)
		require.NoError(t, err)
		require.Equal(t, wf.HoldStatusConfirmed, result.Status, result.Error)
	}
	require.Equal(t, 1, stub.writes)
}
