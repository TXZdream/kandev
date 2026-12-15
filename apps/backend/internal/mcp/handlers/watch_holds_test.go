package handlers

import (
	"context"
	"encoding/json"
	"testing"
	"time"

	mcpprofile "github.com/kandev/kandev/internal/mcp/profile"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/settingscatalog"
	wf "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
	"github.com/stretchr/testify/require"
)

type watchSettingsStub struct {
	executorSettingsStub
	current map[string]any
}

func (s *watchSettingsStub) ReadIntegrationForConfirmation(context.Context, settingscatalog.ResourceTarget) (any, error) {
	return s.current, nil
}

func TestWatchSettingsHold(t *testing.T) {
	registry, err := settingscatalog.DefaultRegistry()
	require.NoError(t, err)
	for _, kind := range []string{"jira_issue_watch", "linear_issue_watch", "sentry_issue_watch", "github_review_watch", "github_issue_watch", "gitlab_review_watch", "gitlab_issue_watch"} {
		t.Run(kind, func(t *testing.T) {
			ctx := context.Background()
			f := newHoldFixture(t)
			f.handlers.settingsRegistry = registry
			wsKey, versionKey, pollKey := "workspace_id", "updated_at", "last_polled_at"
			if kind == "jira_issue_watch" || kind == "linear_issue_watch" || kind == "sentry_issue_watch" {
				wsKey, versionKey, pollKey = "workspaceId", "updatedAt", "lastPolledAt"
			}
			now := time.Now().UTC()
			stub := &watchSettingsStub{current: map[string]any{"id": "watch", wsKey: "ws-parity", versionKey: now, "enabled": false, "prompt": "private-current"}}
			f.handlers.SetSettingsOperations(stub)
			d := ws.NewDispatcher()
			f.handlers.RegisterHandlers(d)
			p := mcpscope.Principal{WorkspaceID: "ws-parity", CallerTaskID: "task-1", CallerSessionID: "s1", Surface: mcpprofile.SurfaceKanbanTask}
			send := func(workspace string) *ws.Message {
				changes := map[string]any{kind + ".enabled": true, "prompt": "private-new"}
				if wsKey == "workspace_id" {
					changes["cleanup_policy"] = "always"
				}
				r, err := d.Dispatch(mcpscope.WithPrincipal(ctx, p), makeWSMessage(t, ws.ActionMCPUpdateSettings, map[string]any{"target": map[string]string{"resource_type": kind, "resource_id": "watch", "workspace_id": workspace}, "changes": changes}))
				require.NoError(t, err)
				return r
			}
			assertWSError(t, send("foreign"), ws.ErrorCodeForbidden)
			stub.current[wsKey] = "other"
			assertWSError(t, send(p.WorkspaceID), ws.ErrorCodeForbidden)
			stub.current[wsKey] = p.WorkspaceID
			id := holdIDFrom(t, send(p.WorkspaceID))
			require.Zero(t, stub.writes)
			held, err := f.handlers.workflowSvc.GetHold(ctx, id)
			require.NoError(t, err)
			raw, err := json.Marshal(held)
			require.NoError(t, err)
			require.NotContains(t, string(raw), "private-")
			require.Contains(t, string(raw), kind)
			require.Contains(t, string(raw), "enabled")
			if wsKey == "workspace_id" {
				require.Contains(t, string(raw), "always")
			}
			stub.current["prompt"] = "private-manual"
			stale, err := f.handlers.ConfirmHold(ctx, p.WorkspaceID, id)
			require.NoError(t, err)
			require.Equal(t, wf.HoldStatusFailed, stale.Status)
			require.Zero(t, stub.writes)
			id = holdIDFrom(t, send(p.WorkspaceID))
			stub.current[pollKey], stub.current[versionKey] = now, now.Add(time.Second)
			result, err := f.handlers.ConfirmHold(ctx, p.WorkspaceID, id)
			require.NoError(t, err)
			require.Equal(t, wf.HoldStatusConfirmed, result.Status, result.Error)
			require.Equal(t, 1, stub.writes)
		})
	}
}
