package backendapp

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/kandev/kandev/internal/auth/authn"
	"github.com/kandev/kandev/internal/mcp/profile"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/settingscatalog"
	"github.com/kandev/kandev/internal/task/models"
	workflowcontroller "github.com/kandev/kandev/internal/workflow/controller"
	wf "github.com/kandev/kandev/internal/workflow/models"
	v1 "github.com/kandev/kandev/pkg/api/v1"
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
