package handlers

import (
	"context"
	"encoding/json"
	"strings"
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
	applied map[string]json.RawMessage
}

func (s *watchSettingsStub) ReadIntegrationForConfirmation(context.Context, settingscatalog.ResourceTarget) (any, error) {
	return s.current, nil
}

func (s *watchSettingsStub) UpdateSettings(ctx context.Context, target settingscatalog.ResourceTarget, changes, options map[string]json.RawMessage) (any, error) {
	s.applied = changes
	return s.executorSettingsStub.UpdateSettings(ctx, target, changes, options)
}

func TestWatchSettingsHold(t *testing.T) {
	registry, err := settingscatalog.DefaultRegistry()
	require.NoError(t, err)
	for _, kind := range []string{"jira_issue_watch", "linear_issue_watch", "sentry_issue_watch", "github_review_watch", "github_issue_watch", "gitlab_review_watch", "gitlab_issue_watch"} {
		for _, surface := range []mcpprofile.Surface{mcpprofile.SurfaceKanbanTask, mcpprofile.SurfaceConfiguration, mcpprofile.SurfaceOfficeTask} {
			t.Run(kind+"/"+string(surface), func(t *testing.T) { checkWatchSettingsHold(t, registry, kind, surface) })
		}
	}
}

func checkWatchSettingsHold(t *testing.T, registry *settingscatalog.Registry, kind string, surface mcpprofile.Surface) {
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
	p := mcpscope.Principal{WorkspaceID: "ws-parity", CallerTaskID: "task-1", CallerSessionID: "s1", Surface: surface}

	changes := map[string]any{kind + ".enabled": true, "prompt": "private-new"}
	if wsKey == "workspace_id" {
		changes["cleanup_policy"] = "always"
	}
	if strings.HasPrefix(kind, "gitlab_") {
		changes[kind+".repository_id"] = "local"
		changes["base_branch"] = "develop"
		changes["max_inflight_tasks"] = nil
	}
	send := func(workspace string) *ws.Message {
		r, err := d.Dispatch(mcpscope.WithPrincipal(ctx, p), makeWSMessage(t, ws.ActionMCPUpdateSettings, map[string]any{"target": map[string]string{"resource_type": kind, "resource_id": "watch", "workspace_id": workspace}, "changes": changes}))
		require.NoError(t, err)
		return r
	}
	stub.denied = true
	assertWSError(t, send(p.WorkspaceID), ws.ErrorCodeForbidden)
	stub.denied = false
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
	if strings.HasPrefix(kind, "gitlab_") {
		for _, field := range []string{"repository_id", "base_branch", "max_inflight_tasks"} {
			require.Contains(t, held.Affected, wf.HoldObject{Kind: "watch_field", ID: field})
		}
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

	applied, err := json.Marshal(stub.applied)
	require.NoError(t, err)
	expected, err := json.Marshal(changes)
	require.NoError(t, err)
	require.JSONEq(t, string(expected), string(applied))
}
