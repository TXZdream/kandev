package handlers

import (
	"context"
	"encoding/json"
	"testing"

	mcpprofile "github.com/kandev/kandev/internal/mcp/profile"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/settingscatalog"
	"github.com/kandev/kandev/internal/task/models"
	wf "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
	"github.com/stretchr/testify/require"
)

func TestRepositorySettingsHold(t *testing.T) {
	ctx := context.Background()
	svc, repo, caller, _ := newWorkspaceSourceAuthorizationFixture(t)
	f := newHoldFixture(t)
	f.handlers.taskSvc = svc
	registry, err := settingscatalog.DefaultRegistry()
	require.NoError(t, err)
	f.handlers.settingsRegistry = registry
	stub := &executorSettingsStub{}
	f.handlers.SetSettingsOperations(stub)
	d := ws.NewDispatcher()
	f.handlers.RegisterHandlers(d)
	p := mcpscope.Principal{WorkspaceID: caller.WorkspaceID, CallerTaskID: caller.ID, CallerSessionID: "session", Surface: mcpprofile.SurfaceKanbanTask}
	send := func(changes map[string]any, validate bool) *ws.Message {
		r, err := d.Dispatch(mcpscope.WithPrincipal(ctx, p), makeWSMessage(t, ws.ActionMCPUpdateSettings, map[string]any{
			"target":  map[string]string{"resource_type": "repository", "resource_id": "repository-sources"},
			"changes": changes, "options": map[string]bool{"validate_only": validate},
		}))
		require.NoError(t, err)
		return r
	}
	patch := map[string]any{"repository.setup_script": "private-command", "secret_bindings": []any{map[string]string{"key": "private-binding"}}}
	p.WorkspaceID = "foreign"
	assertWSError(t, send(patch, false), ws.ErrorCodeForbidden)
	p.WorkspaceID = caller.WorkspaceID
	stub.denied = true
	assertWSError(t, send(patch, false), ws.ErrorCodeForbidden)
	stub.denied = false
	assertWSError(t, send(map[string]any{"setup_script": "first", "repository.setup_script": "second"}, false), ws.ErrorCodeValidation)
	id := holdIDFrom(t, send(patch, false))
	stub.denied = true
	denied, err := f.handlers.ConfirmHold(ctx, p.WorkspaceID, id)
	require.NoError(t, err)
	require.Equal(t, wf.HoldStatusFailed, denied.Status)
	stub.denied = false
	id = holdIDFrom(t, send(patch, false))
	require.Zero(t, stub.writes)
	held, err := f.handlers.workflowSvc.GetHold(ctx, id)
	require.NoError(t, err)
	raw, err := json.Marshal(held)
	require.NoError(t, err)
	require.Contains(t, string(raw), "setup_script")
	require.Contains(t, string(raw), "secret_bindings")
	require.NotContains(t, string(raw), "private-")
	require.Len(t, held.Affected, len(patch)+1)
	current, err := repo.GetRepository(ctx, "repository-sources")
	require.NoError(t, err)
	current.Name = "Manual edit"
	require.NoError(t, repo.UpdateRepository(ctx, current))
	result, err := f.handlers.ConfirmHold(ctx, p.WorkspaceID, id)
	require.NoError(t, err)
	require.Equal(t, wf.HoldStatusFailed, result.Status)
	require.Zero(t, stub.writes)
	id = holdIDFrom(t, send(patch, false))
	result, err = f.handlers.ConfirmHold(ctx, p.WorkspaceID, id)
	require.NoError(t, err)
	require.Equal(t, wf.HoldStatusConfirmed, result.Status, result.Error)
	require.Equal(t, 1, stub.writes)
	require.Equal(t, ws.MessageTypeResponse, send(map[string]any{"remote_url": "https://example.invalid/team/repo.git"}, true).Type)
	require.Equal(t, 2, stub.writes, "validation goes directly to the settings adapter")
}

func TestExecutionSettingsHold(t *testing.T) {
	ctx := context.Background()
	svc, store, caller, _ := newWorkspaceSourceAuthorizationFixture(t)
	f := newHoldFixture(t)
	f.handlers.taskSvc = svc
	registry, err := settingscatalog.DefaultRegistry()
	require.NoError(t, err)
	f.handlers.settingsRegistry = registry
	stub := &executorSettingsStub{}
	f.handlers.SetSettingsOperations(stub)
	d := ws.NewDispatcher()
	f.handlers.RegisterHandlers(d)
	p := mcpscope.Principal{WorkspaceID: caller.WorkspaceID, CallerTaskID: caller.ID, CallerSessionID: "session", Surface: mcpprofile.SurfaceKanbanTask}
	script := &models.RepositoryScript{ID: "script", RepositoryID: "repository-sources", Name: "Deploy", Command: "echo original"}
	require.NoError(t, store.CreateRepositoryScript(ctx, script))
	set := &models.RepositorySet{Name: "Delivery", WorkspaceID: p.WorkspaceID, Items: []models.RepositorySetItem{{RepositoryID: script.RepositoryID}}}
	require.NoError(t, store.CreateRepositorySet(ctx, set))
	env := &models.Environment{Name: "Build", Kind: models.EnvironmentKindDockerImage, ImageTag: "old"}
	require.NoError(t, store.CreateEnvironment(ctx, env))
	for _, tc := range []struct {
		kind, id, name string
		changes        map[string]any
		mutate         func() error
	}{
		{"repository_script", script.ID, script.Name, map[string]any{"command": "private-command"}, func() error { script.Command = "echo later"; return store.UpdateRepositoryScript(ctx, script) }},
		{"repository_set", set.ID, set.Name, map[string]any{"repository_ids": []string{script.RepositoryID}, "description": "private-notes"}, func() error { set.Description = "Manual"; return store.UpdateRepositorySet(ctx, set, nil) }},
		{"repository_set", set.ID, set.Name, map[string]any{"repository_set.repositories": []any{map[string]string{"repository_id": script.RepositoryID, "base_branch": "release/v2"}}}, func() error { set.Description = "New"; return store.UpdateRepositorySet(ctx, set, nil) }},
		{"environment", env.ID, env.Name, map[string]any{"dockerfile": "private-dockerfile", "build_config": map[string]string{"key": "private-option"}}, func() error { env.ImageTag = "new"; return store.UpdateEnvironment(ctx, env) }},
	} {
		t.Run(tc.kind, func(t *testing.T) {
			send := func() *ws.Message {
				r, err := d.Dispatch(mcpscope.WithPrincipal(ctx, p), makeWSMessage(t, ws.ActionMCPUpdateSettings, map[string]any{"target": map[string]string{"resource_type": tc.kind, "resource_id": tc.id}, "changes": tc.changes}))
				require.NoError(t, err)
				return r
			}
			before := stub.writes
			if tc.kind != "environment" {
				p.WorkspaceID = "foreign"
				assertWSError(t, send(), ws.ErrorCodeForbidden)
				p.WorkspaceID = caller.WorkspaceID
			}
			stub.denied = true
			assertWSError(t, send(), ws.ErrorCodeForbidden)
			stub.denied = false
			if members, ok := tc.changes["repository_set.repositories"]; ok {
				tc.changes["repository_ids"] = []string{script.RepositoryID}
				assertWSError(t, send(), ws.ErrorCodeValidation)
				delete(tc.changes, "repository_ids")
				for _, item := range []map[string]string{{"repository_id": "unknown"}, {"repository_id": script.RepositoryID, "base_branch": "a//b"}, {"repository_id": script.RepositoryID, "branch": "main"}} {
					tc.changes["repository_set.repositories"] = []any{item}
					assertWSError(t, send(), ws.ErrorCodeValidation)
				}
				tc.changes["repository_set.repositories"] = members
			}
			id := holdIDFrom(t, send())
			require.Equal(t, before, stub.writes)
			held, err := f.handlers.workflowSvc.GetHold(ctx, id)
			require.NoError(t, err)
			raw, err := json.Marshal(held)
			require.NoError(t, err)
			require.Contains(t, string(raw), tc.name)
			if _, ok := tc.changes["repository_set.repositories"]; ok {
				require.Contains(t, held.Affected, wf.HoldObject{Kind: "set_base_branch", ID: script.RepositoryID, Name: "release/v2"})
			}
			require.NotContains(t, string(raw), "private-")
			if tc.kind == "repository_script" || tc.kind == "repository_set" {
				require.Contains(t, string(raw), "app")
			}
			require.NoError(t, tc.mutate())
			stale, err := f.handlers.ConfirmHold(ctx, p.WorkspaceID, id)
			require.NoError(t, err)
			require.Equal(t, wf.HoldStatusFailed, stale.Status)
			require.Equal(t, before, stub.writes)
			result, err := f.handlers.ConfirmHold(ctx, p.WorkspaceID, holdIDFrom(t, send()))
			require.NoError(t, err)
			require.Equal(t, wf.HoldStatusConfirmed, result.Status, result.Error)
			require.Equal(t, before+1, stub.writes)
		})
	}
}
