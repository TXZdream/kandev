package backendapp

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/kandev/kandev/internal/auth/authn"
	"github.com/kandev/kandev/internal/authz"
	mcphandlers "github.com/kandev/kandev/internal/mcp/handlers"
	"github.com/kandev/kandev/internal/mcp/profile"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/orchestrator/messagequeue"
	"github.com/kandev/kandev/internal/settingscatalog"
	"github.com/kandev/kandev/internal/task/models"
	workflowcontroller "github.com/kandev/kandev/internal/workflow/controller"
	wf "github.com/kandev/kandev/internal/workflow/models"
	v1 "github.com/kandev/kandev/pkg/api/v1"
	ws "github.com/kandev/kandev/pkg/websocket"
)

func TestCommandCenterSettingsUndo(t *testing.T) {
	h := newBootStateTestHarness(t)
	ctx := authn.WithIdentity(t.Context(), authn.Identity{Synthetic: true})
	workspace := "ws"
	require.NoError(t, h.taskRepo.CreateWorkspace(ctx, &models.Workspace{ID: workspace, Name: "Team"}))
	require.NoError(t, h.taskRepo.CreateWorkflow(ctx, &models.Workflow{ID: "flow", WorkspaceID: workspace, Name: "Delivery"}))
	for i, id := range []string{"source", "edited"} {
		require.NoError(t, h.workflowSvc.CreateStep(ctx, &wf.WorkflowStep{ID: id, Name: id, WorkflowID: "flow", Position: i, IsStartStep: i == 0}))
	}
	require.NoError(t, h.taskRepo.CreateTask(ctx, &models.Task{ID: "item", Title: "Work", WorkspaceID: workspace, WorkflowID: "flow", WorkflowStepID: "source", State: v1.TaskStateCreated, Priority: "medium"}))
	h.taskSvc.SetWorkflowChangeJournal(h.workflowSvc)
	h.workflowSvc.RegisterChangeInverse(wf.ChangeKindTaskUpdate, h.taskSvc.UndoTaskUpdate)
	h.workflowSvc.RegisterChangeInverse(wf.ChangeKindWorkflowUpdate, h.taskSvc.UndoWorkflowMetadata)
	h.workflowSvc.RegisterChangeInverse(wf.ChangeKindWorkspaceDefaults, h.taskSvc.UndoWorkspaceDefaults)
	ctrl := workflowcontroller.NewController(h.workflowSvc)
	registry, err := settingscatalog.DefaultRegistry()
	require.NoError(t, err)
	ops := &settingsOperations{registry: registry, deps: settingsDomainDependencies{task: h.taskSvc, workflow: h.workflowSvc, workflowCtrl: ctrl}}
	for _, tc := range []struct {
		kind, id string
		fields   map[string]any
	}{
		{"task", "item", map[string]any{"title": "Updated", "description": "New instructions", "priority": "high"}},
		{"workflow", "flow", map[string]any{"name": "Delivery revised", "description": "Revised", "prompt": "Build", "agent_profile_id": "builder"}},
		{"workspace", workspace, map[string]any{"name": "Revised", "description": "New workspace", "default_executor_id": "worker", "default_environment_id": "dev", "default_agent_profile_id": "builder", "default_config_agent_profile_id": "config"}},
		{"workflow_step", "edited", map[string]any{
			"name": "Review", "color": "#112233", "stage_type": "review", "prompt": "Review changes",
			"events":            map[string]any{"on_enter": []any{map[string]any{"type": "start_agent"}}},
			"allow_manual_move": true, "is_start_step": true, "show_in_command_panel": true, "auto_archive_after_hours": float64(12),
			"agent_profile_id": "reviewer", "profile_session_start_policy": "new", "profile_session_end_policy": "park", "wip_limit": float64(2), "pull_from_step_id": "source", "auto_advance_requires_signal": true, "cancel_triggers_turn_complete": true,
		}},
	} {
		t.Run(tc.kind, func(t *testing.T) {
			target := settingscatalog.ResourceTarget{ResourceType: tc.kind, ResourceID: &tc.id, WorkspaceID: &workspace}
			if tc.kind == "workspace" {
				target.WorkspaceID = nil
			}
			require.NoError(t, registry.ValidateTarget(target))
			caller := mcpscope.WithPrincipal(ctx, mcpscope.Principal{Surface: profile.SurfaceKanbanTask, CallerTaskID: "item", CallerSessionID: tc.kind, WorkspaceID: workspace})
			checkCommandCenterSettings(t, caller, ops, ctrl, target, tc.fields)
			start, err := h.workflowSvc.GetStep(ctx, "source")
			require.NoError(t, err)
			require.True(t, start.IsStartStep)
		})
	}
}

func checkCommandCenterSettings(t *testing.T, ctx context.Context, ops *settingsOperations, ctrl *workflowcontroller.Controller, target settingscatalog.ResourceTarget, fields map[string]any) {
	domain, ok := ops.registry.Domain(target.ResourceType)
	require.True(t, ok)
	changes := map[string]json.RawMessage{}
	var keys []string
	for _, field := range domain.Fields {
		if !field.Writable {
			continue
		}
		require.Contains(t, fields, field.FieldPath)
		raw, err := json.Marshal(fields[field.FieldPath])
		require.NoError(t, err)
		changes[field.Key] = raw
		keys = append(keys, field.Key)
	}
	require.Len(t, keys, len(fields))
	read := func() any {
		result, err := ops.ReadSettings(ctx, target, keys)
		require.NoError(t, err)
		return result.(map[string]any)["values"]
	}
	before := read()
	_, err := ops.UpdateSettings(ctx, target, changes, nil)
	require.NoError(t, err)
	require.Equal(t, fields, read())
	caller, ok := mcpscope.PrincipalFromContext(ctx)
	require.True(t, ok)
	changesList, err := ctrl.ListChanges(ctx, caller.WorkspaceID, wf.ChangeListOptions{SessionID: caller.CallerSessionID})
	require.NoError(t, err)
	require.Len(t, changesList, 1)
	change := changesList[0]
	require.Equal(t, *target.ResourceID, change.ResourceID)
	require.Equal(t, wf.ChangeSourceAssistant, change.Source)
	_, err = ctrl.UndoChange(ctx, caller.WorkspaceID, change.ID)
	require.NoError(t, err)
	require.Equal(t, before, read())
	caller.WorkspaceID = "foreign"
	foreign := mcpscope.WithPrincipal(ctx, caller)
	for _, hint := range []*string{nil, target.WorkspaceID, &caller.WorkspaceID} {
		target.WorkspaceID = hint
		_, err = ops.ReadSettings(foreign, target, keys)
		require.Error(t, err)
		_, err = ops.UpdateSettings(foreign, target, changes, nil)
		require.Error(t, err)
	}
	target.WorkspaceID = nil
	require.Equal(t, before, read())
}

// @covers AC-TASKS-COMMAND-CENTER-001.1, AC-TASKS-COMMAND-CENTER-001.2
func TestConversationWorkflowPermission(t *testing.T) {
	h := newBootStateTestHarness(t)
	ctx := t.Context()
	const workspace = "workflow-permissions"
	require.NoError(t, h.taskRepo.CreateWorkspace(ctx, &models.Workspace{ID: workspace, Name: "Team", OwnerID: "owner"}))
	require.NoError(t, h.taskRepo.UpsertWorkspaceMember(ctx, &models.WorkspaceMember{WorkspaceID: workspace, UserID: "viewer", Role: string(authz.WorkspaceRoleViewer)}))
	h.taskSvc.SetWorkflowChangeJournal(h.workflowSvc)
	registry, err := settingscatalog.DefaultRegistry()
	require.NoError(t, err)
	handlers := mcphandlers.NewHandlers(h.taskSvc, workflowcontroller.NewController(h.workflowSvc), nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, newTestLogger())
	handlers.SetConfigDeps(h.workflowSvc, nil, nil)
	handlers.SetSettingsCatalog(registry)
	handlers.SetSettingsOperations(&settingsOperations{registry: registry, deps: settingsDomainDependencies{task: h.taskSvc, workflow: h.workflowSvc}})
	dispatcher := ws.NewDispatcher()
	handlers.RegisterHandlers(dispatcher)
	for _, surface := range []profile.Surface{profile.SurfaceKanbanTask, profile.SurfaceConfiguration} {
		for _, action := range []string{ws.ActionMCPUpdateWorkflow, ws.ActionMCPUpdateSettings} {
			t.Run(string(surface)+"/"+action, func(t *testing.T) {
				id := string(surface) + action
				require.NoError(t, h.taskRepo.CreateWorkflow(ctx, &models.Workflow{ID: id, WorkspaceID: workspace, Name: "Original"}))
				caller := mcpscope.WithPrincipal(ctx, mcpscope.Principal{Surface: surface, WorkspaceID: workspace, CallerTaskID: "task", CallerSessionID: id})
				payload := map[string]any{"workflow_id": id, "name": "Approved"}
				if action == ws.ActionMCPUpdateSettings {
					payload = map[string]any{
						"target":  map[string]any{"resource_type": "workflow", "resource_id": id, "workspace_id": workspace},
						"changes": map[string]string{"name": "Approved"},
					}
				}
				send := func(user string) *ws.Message {
					t.Helper()
					msg, err := ws.NewRequest("edit", action, payload)
					require.NoError(t, err)
					response, err := dispatcher.Dispatch(authn.WithIdentity(caller, authn.Identity{UserID: user, Role: authn.RoleMember}), msg)
					require.NoError(t, err)
					require.NotNil(t, response)
					return response
				}
				denied := send("viewer")
				require.Equal(t, ws.MessageTypeError, denied.Type)
				var failure ws.ErrorPayload
				require.NoError(t, json.Unmarshal(denied.Payload, &failure))
				require.Equal(t, ws.ErrorCodeForbidden, failure.Code, failure.Message)
				require.Contains(t, failure.Message, "workspace management")
				before, err := h.taskRepo.GetWorkflow(ctx, id)
				require.NoError(t, err)
				require.Equal(t, "Original", before.Name)
				approved := send("owner")
				require.Equal(t, ws.MessageTypeResponse, approved.Type, string(approved.Payload))
				after, err := h.taskRepo.GetWorkflow(ctx, id)
				require.NoError(t, err)
				require.Equal(t, "Approved", after.Name)
				changes, err := h.workflowSvc.ListChanges(ctx, workspace, wf.ChangeListOptions{SessionID: id})
				require.NoError(t, err)
				require.Len(t, changes, 1)
			})
		}
	}
}

// @covers AC-TASKS-COMMAND-CENTER-001.2
func TestConversationSettingsPermission(t *testing.T) {
	h := newBootStateTestHarness(t)
	ctx := t.Context()
	const workspace = "visible"
	require.NoError(t, h.taskRepo.CreateWorkspace(ctx, &models.Workspace{ID: workspace, Name: "Delivery", OwnerID: "owner"}))
	require.NoError(t, h.taskRepo.UpsertWorkspaceMember(ctx, &models.WorkspaceMember{WorkspaceID: workspace, UserID: "viewer", Role: string(authz.WorkspaceRoleViewer)}))
	registry, err := settingscatalog.DefaultRegistry()
	require.NoError(t, err)
	ctrl := workflowcontroller.NewController(h.workflowSvc)
	handlers := mcphandlers.NewHandlers(h.taskSvc, ctrl, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, newTestLogger())
	handlers.SetConfigDeps(h.workflowSvc, nil, nil)
	handlers.SetSettingsCatalog(registry)
	deps := managedFixture(t, h.db)
	deps.task, deps.workflow, deps.workflowCtrl = h.taskSvc, h.workflowSvc, ctrl
	handlers.SetSettingsOperations(&settingsOperations{registry: registry, deps: deps})
	dispatcher := ws.NewDispatcher()
	handlers.RegisterHandlers(dispatcher)
	for _, surface := range []profile.Surface{profile.SurfaceKanbanTask, profile.SurfaceConfiguration} {
		viewer := authn.WithIdentity(ctx, authn.Identity{UserID: "viewer", Role: authn.RoleMember})
		caller := mcpscope.WithPrincipal(viewer, mcpscope.Principal{Surface: surface, WorkspaceID: workspace, CallerTaskID: "task", CallerSessionID: "session"})
		for _, tc := range []struct {
			kind, id, key, permission string
			scope                     authz.Scope
		}{
			{"workspace", workspace, "description", "workspace management", authz.ScopeWorkspaceManage},
			{"workflow_step", "stage", "name", "workspace management", authz.ScopeWorkspaceManage},
			{"task", "target", "title", "edit tasks", authz.ScopeTaskWrite},
			{"executor", "worker", "name", "organization configuration", authz.ScopeOrgConfigManage},
			{"editor", "sample", "name", "organization configuration", authz.ScopeOrgConfigManage},
			{"runtime_flag", "features.office", "override", "organization settings", authz.ScopeOrgSettingsManage},
			{"repository_set", "selection", "name", "workspace management", authz.ScopeWorkspaceManage},
			{"repository_script", "command", "command", "workspace management", authz.ScopeWorkspaceManage},
		} {
			t.Run(string(surface)+"/"+tc.kind, func(t *testing.T) {
				target := map[string]string{"resource_type": tc.kind, "resource_id": tc.id}
				if tc.kind == "task" || tc.kind == "workflow_step" || tc.kind == "repository_set" || tc.kind == "repository_script" {
					target["workspace_id"] = workspace
				}
				var value any = "Private draft"
				if tc.kind == "runtime_flag" {
					value = true
				}
				msg, err := ws.NewRequest("edit", ws.ActionMCPUpdateSettings, map[string]any{"target": target, "changes": map[string]any{tc.kind + "." + tc.key: value}})
				require.NoError(t, err)
				response, err := dispatcher.Dispatch(caller, msg)
				require.NoError(t, err)
				require.Equal(t, ws.MessageTypeError, response.Type)
				var failure ws.ErrorPayload
				require.NoError(t, json.Unmarshal(response.Payload, &failure))
				require.Equal(t, ws.ErrorCodeForbidden, failure.Code, failure.Message)
				require.Contains(t, failure.Message, tc.permission)
				require.Equal(t, string(tc.scope), failure.Details["scope"])
				require.NotContains(t, string(response.Payload), "Private draft")
			})
		}
	}
	require.NoError(t, h.taskRepo.CreateWorkspace(ctx, &models.Workspace{ID: "hidden", Name: "Confidential", OwnerID: "owner"}))
	viewer := authn.WithIdentity(ctx, authn.Identity{UserID: "viewer", Role: authn.RoleMember})
	for _, id := range []string{"hidden", "missing"} {
		msg, err := ws.NewRequest("edit", ws.ActionMCPUpdateSettings, map[string]any{
			"target":  map[string]any{"resource_type": "workspace", "resource_id": id},
			"changes": map[string]any{"description": "Private draft"},
		})
		require.NoError(t, err)
		response, err := dispatcher.Dispatch(viewer, msg)
		require.NoError(t, err)
		var failure ws.ErrorPayload
		require.NoError(t, json.Unmarshal(response.Payload, &failure))
		require.Equal(t, ws.ErrorCodeNotFound, failure.Code)
		require.Empty(t, failure.Details)
		require.NotContains(t, string(response.Payload), "Confidential")
	}
	holds, err := h.workflowSvc.ListHolds(ctx, workspace, wf.HoldStatusHeld, 10)
	require.NoError(t, err)
	require.Empty(t, holds)
}

// @covers AC-TASKS-COMMAND-CENTER-001.2
func TestConversationMovePermission(t *testing.T) {
	h := newBootStateTestHarness(t)
	ctx := t.Context()
	const workspace = "moves"
	require.NoError(t, h.taskRepo.CreateWorkspace(ctx, &models.Workspace{ID: workspace, Name: "Team", OwnerID: "owner"}))
	require.NoError(t, h.taskRepo.UpsertWorkspaceMember(ctx, &models.WorkspaceMember{WorkspaceID: workspace, UserID: "viewer", Role: string(authz.WorkspaceRoleViewer)}))
	require.NoError(t, h.taskRepo.CreateWorkflow(ctx, &models.Workflow{ID: "flow", WorkspaceID: workspace, Name: "Delivery"}))
	for i, id := range []string{"source", "target"} {
		require.NoError(t, h.workflowSvc.CreateStep(ctx, &wf.WorkflowStep{ID: id, Name: id, WorkflowID: "flow", Position: i, IsStartStep: i == 0}))
	}
	queue := messagequeue.NewServiceMemory(newTestLogger())
	handlers := mcphandlers.NewHandlers(h.taskSvc, workflowcontroller.NewController(h.workflowSvc), nil, nil, nil, h.taskRepo, nil, nil, nil, nil, nil, queue, newTestLogger())
	handlers.SetConfigDeps(h.workflowSvc, nil, nil)
	dispatcher := ws.NewDispatcher()
	handlers.RegisterHandlers(dispatcher)
	viewer := authn.WithIdentity(ctx, authn.Identity{UserID: "viewer", Role: authn.RoleMember})
	for _, state := range []string{"idle", "running"} {
		require.NoError(t, h.taskRepo.CreateTask(ctx, &models.Task{ID: state, Title: "Work", WorkspaceID: workspace, WorkflowID: "flow", WorkflowStepID: "source", State: v1.TaskStateCreated, Priority: "medium"}))
		if state == "running" {
			require.NoError(t, h.taskRepo.CreateTaskSession(ctx, &models.TaskSession{ID: "active", TaskID: state, State: models.TaskSessionStateRunning, IsPrimary: true}))
		}
		for _, step := range []string{"source", "target"} {
			t.Run(state+"/"+step, func(t *testing.T) {
				msg, err := ws.NewRequest("move", ws.ActionMCPMoveTask, map[string]string{"task_id": state, "workflow_id": "flow", "workflow_step_id": step})
				require.NoError(t, err)
				response, err := dispatcher.Dispatch(viewer, msg)
				require.NoError(t, err)
				require.Equal(t, ws.MessageTypeError, response.Type)
				var failure ws.ErrorPayload
				require.NoError(t, json.Unmarshal(response.Payload, &failure))
				require.Equal(t, ws.ErrorCodeForbidden, failure.Code, failure.Message)
				require.Contains(t, failure.Message, "edit tasks")
			})
		}
	}
	pending, err := queue.ListPendingMoves(ctx)
	require.NoError(t, err)
	require.Empty(t, pending)
	for _, id := range []string{"idle", "running"} {
		task, err := h.taskRepo.GetTask(ctx, id)
		require.NoError(t, err)
		require.Equal(t, "source", task.WorkflowStepID)
	}
}
