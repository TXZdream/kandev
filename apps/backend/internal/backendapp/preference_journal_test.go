package backendapp

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/jmoiron/sqlx"
	_ "github.com/mattn/go-sqlite3"
	"github.com/stretchr/testify/require"
	"go.uber.org/zap"

	"github.com/kandev/kandev/internal/auth/authn"
	"github.com/kandev/kandev/internal/common/logger"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/settingscatalog"
	usercontroller "github.com/kandev/kandev/internal/user/controller"
	userservice "github.com/kandev/kandev/internal/user/service"
	"github.com/kandev/kandev/internal/user/store"
	wf "github.com/kandev/kandev/internal/workflow/models"
)

type preferenceRecorder struct{ records []wf.ResourceChange }

func (j *preferenceRecorder) RecordResourceChange(_ context.Context, c wf.ResourceChange) *wf.WorkspaceChange {
	j.records = append(j.records, c)
	return nil
}

func preferenceFixture(t *testing.T) (*settingsOperations, *userservice.Service, *preferenceRecorder, context.Context) {
	t.Helper()
	db, err := sqlx.Open("sqlite3", ":memory:")
	require.NoError(t, err)
	db.SetMaxOpenConns(1)
	t.Cleanup(func() { require.NoError(t, db.Close()) })
	repo, _, err := store.Provide(db, db)
	require.NoError(t, err)
	log, err := logger.NewFromZap(zap.NewNop())
	require.NoError(t, err)
	svc := userservice.NewService(repo, nil, log)
	journal := &preferenceRecorder{}
	svc.SetPreferenceJournal(journal)
	registry, err := buildSettingsRegistry()
	require.NoError(t, err)
	ops := &settingsOperations{user: usercontroller.NewController(svc), registry: registry}
	return ops, svc, journal, authn.WithIdentity(t.Context(), authn.Identity{Synthetic: true})
}

func TestAssistantPreferencePrivacy(t *testing.T) {
	ops, svc, journal, owner := preferenceFixture(t)
	ctx := mcpscope.WithPrincipal(owner, mcpscope.Principal{WorkspaceID: "ws", CallerTaskID: "task", CallerSessionID: "session"})
	original, err := svc.GetUserSettings(ctx)
	require.NoError(t, err)
	target := settingscatalog.ResourceTarget{ResourceType: "user_settings"}
	values, err := ops.ReadSettings(ctx, target, []string{"changes_panel_layout"})
	require.NoError(t, err)
	require.Contains(t, values.(map[string]any)["values"], "changes_panel_layout")
	_, err = ops.UpdateSettings(ctx, target, map[string]json.RawMessage{
		"user_settings.changes_panel_layout": json.RawMessage(`"tree"`),
		"terminal_font_family":               json.RawMessage(`"discarded-font"`),
	}, nil)
	require.Error(t, err)
	require.Empty(t, journal.records)
	unchanged, err := svc.GetUserSettings(ctx)
	require.NoError(t, err)
	require.Equal(t, original.TerminalFontFamily, unchanged.TerminalFontFamily)
	changes := map[string]json.RawMessage{"user_settings.terminal_font_family": json.RawMessage(`"private-font"`)}
	for range 2 {
		result, err := ops.UpdateSettings(ctx, settingscatalog.ResourceTarget{ResourceType: "user_settings"}, changes, nil)
		require.NoError(t, err)
		require.NotContains(t, result, "settings")
	}
	require.Len(t, journal.records, 1)
	record := journal.records[0]
	payload, err := json.Marshal(record)
	require.NoError(t, err)
	require.NotContains(t, string(payload), "private-font")
	after, err := json.Marshal(record.After)
	require.NoError(t, err)
	c := &wf.WorkspaceChange{WorkspaceID: record.WorkspaceID, ContainerID: record.ContainerID, ResourceID: record.ResourceID, After: after}
	foreign := authn.WithIdentity(context.Background(), authn.Identity{UserID: "other"})
	require.ErrorIs(t, svc.UndoPreferences(foreign, c), wf.ErrChangeNotFound)
	require.NoError(t, svc.UndoPreferences(owner, c))
	got, err := svc.GetUserSettings(ctx)
	require.NoError(t, err)
	require.Equal(t, original.TerminalFontFamily, got.TerminalFontFamily)
}

func undoPreference(t *testing.T, svc *userservice.Service, owner context.Context, record wf.ResourceChange) {
	t.Helper()
	after, err := json.Marshal(record.After)
	require.NoError(t, err)
	require.NoError(t, svc.UndoPreferences(owner, &wf.WorkspaceChange{
		WorkspaceID: record.WorkspaceID, ContainerID: record.ContainerID, ResourceID: record.ResourceID, After: after,
	}))
}

// Exercise the actual DTO, user store and private inverse. A field counted
// as writable must change the value returned by the next settings read.
func TestAssistantPreferenceScalarRoundTrip(t *testing.T) {
	ops, svc, journal, owner := preferenceFixture(t)
	ctx := mcpscope.WithPrincipal(owner, mcpscope.Principal{WorkspaceID: "ws", CallerTaskID: "task", CallerSessionID: "session"})
	target := settingscatalog.ResourceTarget{ResourceType: "user_settings"}
	domain, ok := ops.registry.Domain(target.ResourceType)
	require.True(t, ok)
	samples := map[string]any{
		"workspace_id": "ws", "kanban_view_mode": "list", "startup_page": "threads", "workflow_filter_id": "flow",
		"tasks_list_sort": "title_asc", "tasks_list_group": "repository", "preferred_shell": "/bin/bash", "default_editor_id": "editor",
		"chat_submit_key": "enter", "mcp_task_agent_profile_default": "workspace_default", "release_notes_last_seen_version": "1.2.3",
		"jira_default_view_id": "project", "default_utility_agent_id": "agent", "default_utility_model": "model", "default_utility_agent_profile_id": "profile",
		"terminal_font_family": "private-font", "last_seen_display": "relative", "message_time_display": "absolute_long",
		"sidebar_new_task_style": "compact", "kanban_sort": "priority_desc",
		"unread_task_dot_hide_delay_seconds": float64(17), "terminal_font_size": float64(17), "sidebar_hover_delay_ms": float64(300),
	}
	for _, field := range domain.Fields {
		if !field.Writable || field.JSONType == "array" || field.JSONType == "object" {
			continue
		}
		key := field.FieldPath
		if key == "sidebar_active_view_id" || key == "thread_active_view_id" {
			continue
		}
		t.Run(key, func(t *testing.T) {
			read := func() any {
				result, err := ops.ReadSettings(ctx, target, []string{field.Key})
				require.NoError(t, err)
				values := result.(map[string]any)["values"].(map[string]any)
				require.Contains(t, values, key)
				return values[key]
			}
			before := read()
			want := samples[key]
			if field.JSONType == "boolean" {
				want = !before.(bool)
			}
			require.NotNil(t, want)
			require.NotEqual(t, before, want)
			raw, err := json.Marshal(want)
			require.NoError(t, err)
			n := len(journal.records)
			_, err = ops.UpdateSettings(ctx, target, map[string]json.RawMessage{field.Key: raw}, nil)
			require.NoError(t, err)
			require.Equal(t, want, read())
			require.Len(t, journal.records, n+1)
			undoPreference(t, svc, owner, journal.records[n])
			require.Equal(t, before, read())
		})
	}
}

func TestAssistantPreferenceWorkspaceViews(t *testing.T) {
	ops, svc, journal, owner := preferenceFixture(t)
	svc.SetSidebarWorkspaceAccess(func(context.Context) ([]string, error) { return []string{"ws", "other"}, nil })
	target := settingscatalog.ResourceTarget{ResourceType: "user_settings"}
	contextFor := func(workspace string) context.Context {
		return mcpscope.WithPrincipal(owner, mcpscope.Principal{WorkspaceID: workspace, CallerTaskID: "task", CallerSessionID: "session"})
	}
	keys := []string{"sidebar_active_view_id", "user_settings.sidebar_views", "sidebar_draft", "workspace_id"}
	read := func(workspace string) map[string]any {
		result, err := ops.ReadSettings(contextFor(workspace), target, keys)
		require.NoError(t, err)
		return result.(map[string]any)["values"].(map[string]any)
	}
	before := read("ws")
	other := read("other")
	changes := map[string]json.RawMessage{
		"sidebar_active_view_id":      json.RawMessage(`"review"`),
		"user_settings.sidebar_views": json.RawMessage(`[{"id":"review","name":"Review"}]`),
		"sidebar_draft":               json.RawMessage(`{"base_view_id":"review","group":"repository"}`),
	}
	_, err := ops.UpdateSettings(contextFor("ws"), target, changes, nil)
	require.NoError(t, err)
	got := read("ws")
	require.Equal(t, "review", got["sidebar_active_view_id"])
	require.Equal(t, "Review", got["sidebar_views"].([]any)[0].(map[string]any)["name"])
	require.Equal(t, "repository", got["sidebar_draft"].(map[string]any)["group"])
	require.Equal(t, before["workspace_id"], got["workspace_id"])
	require.Equal(t, other, read("other"))
	changes["workspace_id"] = json.RawMessage(`"other"`)
	_, err = ops.UpdateSettings(contextFor("ws"), target, changes, nil)
	require.Error(t, err)
	require.Equal(t, other, read("other"))
	require.Len(t, journal.records, 1)
	undoPreference(t, svc, owner, journal.records[0])
	require.Equal(t, before, read("ws"))
}

func TestAssistantPreferenceCollections(t *testing.T) {
	samples := map[string]string{
		"repository_ids":                          `["repo"]`,
		"lsp_auto_install_languages":              `["rust"]`,
		"lsp_server_configs":                      `{"rust":{"check":true}}`,
		"sidebar_task_prefs":                      `{"pinned_task_ids":["task"]}`,
		"sidebar_task_color_automation":           `{"enabled":true,"rules":[]}`,
		"sidebar_task_colors":                     `{"task":"blue"}`,
		"sidebar_task_color_patch":                `{"colors":{"task":"red"}}`,
		"task_create_last_used":                   `{"branch":"main"}`,
		"keyboard_shortcuts":                      `{"new_task":{"key":"T"}}`,
		"system_metrics_display":                  `{"simplified":true}`,
		"app_status_bar_order":                    `{"left_item_ids":["builtin:metrics"]}`,
		"quick_chat_tab_order_by_workspace":       `{"ws":["session"]}`,
		"kanban_hidden_step_ids":                  `{"workflow":["stage"]}`,
		"workflow_ids_with_auto_hide_empty_steps": `["workflow"]`,
		"kanban_priority_filter_tokens":           `["high"]`,
		"sidebar_layouts_by_workspace":            `{"workspace_id":"ws","expected_revision":0,"layout":{"version":1,"nodes":[]}}`,
	}
	for _, key := range []string{"jira_saved_views", "jira_task_presets", "github_saved_presets", "github_default_query_presets", "gitlab_saved_presets"} {
		samples[key] = `{"saved":["query"]}`
	}
	for key, value := range samples {
		t.Run(key, func(t *testing.T) {
			readKey := key
			if key == "sidebar_task_color_patch" {
				readKey = "sidebar_task_colors"
			}
			checkPreferenceCollection(t, map[string]json.RawMessage{key: json.RawMessage(value)}, readKey)
		})
	}
	t.Run("thread_views", func(t *testing.T) {
		checkPreferenceCollection(t, map[string]json.RawMessage{
			"thread_views":          json.RawMessage(`[{"id":"review","name":"Review","task_scope":{"mode":"all"},"sort":{"key":"attention","direction":"asc"}}]`),
			"thread_active_view_id": json.RawMessage(`"review"`),
			"thread_view_draft":     json.RawMessage(`{"base_view_id":"review","task_scope":{"mode":"all"},"layout":"grid"}`),
		}, "thread_views", "thread_active_view_id", "thread_view_draft")
	})
}

func checkPreferenceCollection(t *testing.T, changes map[string]json.RawMessage, keys ...string) {
	t.Helper()
	ops, svc, journal, owner := preferenceFixture(t)
	svc.SetSidebarWorkspaceAccess(func(context.Context) ([]string, error) { return []string{"ws"}, nil })
	ctx := mcpscope.WithPrincipal(owner, mcpscope.Principal{WorkspaceID: "ws", CallerTaskID: "task", CallerSessionID: "session"})
	target := settingscatalog.ResourceTarget{ResourceType: "user_settings"}
	read := func() map[string]any {
		result, err := ops.ReadSettings(ctx, target, keys)
		require.NoError(t, err)
		values := result.(map[string]any)["values"].(map[string]any)
		if layouts, ok := values["sidebar_layouts_by_workspace"].(map[string]any); ok {
			delete(layouts["ws"].(map[string]any), "revision")
		}
		return values
	}
	before := read()
	_, err := ops.UpdateSettings(ctx, target, changes, nil)
	require.NoError(t, err)
	saved := read()
	for _, key := range keys {
		require.Contains(t, saved, key)
		require.NotEqual(t, before[key], saved[key], key)
	}
	require.Len(t, journal.records, 1)
	undoPreference(t, svc, owner, journal.records[0])
	require.Equal(t, before, read())
}
