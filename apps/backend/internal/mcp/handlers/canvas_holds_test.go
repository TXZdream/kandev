package handlers

import (
	"net/http"
	"testing"

	"github.com/stretchr/testify/require"

	mcpprofile "github.com/kandev/kandev/internal/mcp/profile"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	wf "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

func TestCanvasWritesRequireConfirmation(t *testing.T) {
	for _, tc := range []struct {
		action string
		args   map[string]any
	}{
		{ws.ActionMCPCreateCanvas, map[string]any{"title": "Dashboard", "summary": "Private summary"}},
		{ws.ActionMCPPublishCanvas, map[string]any{"canvas_id": "canvas-1", "source_path": "private-path"}},
	} {
		t.Run(tc.action, func(t *testing.T) {
			f := newHoldFixture(t)
			fake := &canvasAuthoringServiceFake{}
			f.handlers.SetCanvasAuthoringService(fake)
			d := ws.NewDispatcher()
			f.handlers.RegisterHandlers(d)
			ctx := mcpscope.WithPrincipal(canvasExecutionContext(), mcpscope.Principal{WorkspaceID: "ws-parity", CallerTaskID: "task-1", CallerSessionID: "session-1", Surface: mcpprofile.SurfaceKanbanTask})
			request := func() string {
				response, err := d.Dispatch(ctx, makeWSMessage(t, tc.action, tc.args))
				require.NoError(t, err)
				return "/api/v1/workspaces/ws-parity/holds/" + holdIDFrom(t, response)
			}
			path := request()
			require.False(t, fake.called)
			preview := string(f.routes(http.MethodGet, "/api/v1/workspaces/ws-parity/holds?status=held", http.StatusOK))
			require.Contains(t, preview, "Dashboard")
			require.NotContains(t, preview, "Private summary")
			require.NotContains(t, preview, "private-path")
			require.NotContains(t, preview, "execution-1")
			f.routes(http.MethodPost, path+"/cancel", http.StatusOK)
			require.False(t, fake.called)
			path = request()
			confirmed := holdFromBody(t, f.routes(http.MethodPost, path+"/confirm", http.StatusOK))
			require.Equal(t, wf.HoldStatusConfirmed, confirmed.Status)
			require.True(t, fake.called)
			require.Equal(t, "execution-1", fake.create.Agent.ExecutionID)
			fake.called = false
			f.routes(http.MethodPost, path+"/confirm", http.StatusOK)
			require.False(t, fake.called)
		})
	}
}

func fakeCanvasApproval() *CanvasApproval {
	return &CanvasApproval{WorkspaceID: "ws-parity", Fingerprint: "private-fingerprint", Affected: []wf.HoldObject{{Kind: "canvas", Name: "Dashboard"}}}
}
