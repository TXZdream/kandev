package handlers

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/require"

	mcpprofile "github.com/kandev/kandev/internal/mcp/profile"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/task/models"
	sqlite "github.com/kandev/kandev/internal/task/repository/sqlite"
	"github.com/kandev/kandev/internal/task/service"
	wf "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

type contentFixture struct {
	holdFixture
	repo      *sqlite.Repository
	task      *models.Task
	principal mcpscope.Principal
}

func newContentFixture(t *testing.T) contentFixture {
	svc, repo, parent, child := newWorkspaceSourceAuthorizationFixture(t)
	f := newHoldFixture(t)
	h := f.handlers
	h.taskSvc = svc
	log := testLogger(t)
	h.walkthroughService = service.NewWalkthroughService(repo, nil, log)
	h.planService = service.NewPlanService(repo, nil, log)
	h.handoffSvc = service.NewHandoffService(repo, repo, service.NewDocumentService(repo, log), nil, nil, log)
	h.SetConfigDeps(h.workflowSvc, nil, nil)
	f.dispatcher = ws.NewDispatcher()
	h.RegisterHandlers(f.dispatcher)
	return contentFixture{f, repo, parent, mcpscope.Principal{WorkspaceID: parent.WorkspaceID, CallerTaskID: child.ID, CallerSessionID: "editing", Surface: mcpprofile.SurfaceKanbanTask}}
}

func (f contentFixture) send(t *testing.T, action string, payload map[string]any) *ws.Message {
	t.Helper()
	payload["task_id"] = f.task.ID
	response, err := f.dispatcher.Dispatch(mcpscope.WithPrincipal(context.Background(), f.principal), makeWSMessage(t, action, payload))
	require.NoError(t, err)
	return response
}

func (f contentFixture) write(t *testing.T, action string, payload map[string]any) *wf.WorkspaceChange {
	t.Helper()
	response := f.send(t, action, payload)
	require.Equal(t, ws.MessageTypeResponse, response.Type, string(response.Payload))
	changes, err := f.handlers.workflowSvc.ListChanges(context.Background(), f.task.WorkspaceID, wf.ChangeListOptions{SessionID: f.principal.CallerSessionID})
	require.NoError(t, err)
	require.NotEmpty(t, changes)
	row := changes[0]
	require.Equal(t, wf.ChangeStatusApplied, row.Status)
	raw, err := json.Marshal(row)
	require.NoError(t, err)
	require.NotContains(t, string(raw), "private-")
	return row
}

func (f contentFixture) undo(t *testing.T, change *wf.WorkspaceChange) {
	t.Helper()
	ctrl := f.handlers.workflowCtrl
	restored, err := ctrl.UndoChange(context.Background(), f.task.WorkspaceID, change.ID)
	require.NoError(t, err)
	require.Equal(t, wf.ChangeStatusUndone, restored.Status)
	_, err = ctrl.UndoChange(context.Background(), f.task.WorkspaceID, change.ID)
	require.ErrorIs(t, err, wf.ErrChangeNotUndoable)
}

func TestContentChangeCreationReplacementAndConflict(t *testing.T) {
	for _, action := range []string{ws.ActionMCPShowWalkthrough, ws.ActionMCPWriteTaskDocument, ws.ActionMCPCreateTaskPlan} {
		t.Run(action, func(t *testing.T) {
			ctx := context.Background()
			f := newContentFixture(t)
			write := func(value string) *wf.WorkspaceChange {
				payload := map[string]any{"title": value, "content": "private-" + value, "document_key": "brief", "caller_task_id": f.principal.CallerTaskID,
					"steps": []models.WalkthroughStep{{File: "private-file", Line: 1, Text: "private-" + value}}}
				if action == ws.ActionMCPCreateTaskPlan {
					plan, err := f.repo.GetTaskPlan(ctx, f.task.ID)
					require.NoError(t, err)
					if plan != nil {
						payload["expected_version"] = plan.WriteVersion
						return f.write(t, ws.ActionMCPUpdateTaskPlan, payload)
					}
				}
				return f.write(t, action, payload)
			}
			f.undo(t, write("first"))
			require.Empty(t, f.body(t, action))
			write("original")
			f.undo(t, write("replacement"))
			require.Equal(t, "private-original", f.body(t, action))
			stale := write("stale")
			newer := write("newer")
			_, err := f.handlers.workflowCtrl.UndoChange(ctx, f.task.WorkspaceID, stale.ID)
			var conflict *wf.ChangeConflictError
			require.ErrorAs(t, err, &conflict)
			require.NotNil(t, conflict.Blocking)
			require.Equal(t, newer.ID, conflict.Blocking.ID)
			require.Equal(t, "private-newer", f.body(t, action))
		})
	}
}

func (f contentFixture) body(t *testing.T, action string) string {
	ctx := context.Background()
	switch action {
	case ws.ActionMCPWriteTaskDocument:
		d, err := f.repo.GetDocument(ctx, f.task.ID, "brief")
		require.NoError(t, err)
		if d != nil {
			return d.Content
		}
	case ws.ActionMCPShowWalkthrough:
		w, err := f.repo.GetTaskWalkthrough(ctx, f.task.ID)
		require.NoError(t, err)
		if w != nil {
			return w.Steps[0].Text
		}
	default:
		p, err := f.repo.GetTaskPlan(ctx, f.task.ID)
		require.NoError(t, err)
		if p != nil {
			return p.Content
		}
	}
	return ""
}

func TestContentChangeExactEditAndRevisionRecovery(t *testing.T) {
	f := newContentFixture(t)
	ctx := context.Background()
	read := func() *models.TaskPlan {
		plan, err := f.repo.GetTaskPlan(ctx, f.task.ID)
		require.NoError(t, err)
		require.NotNil(t, plan)
		return plan
	}
	f.write(t, ws.ActionMCPCreateTaskPlan, map[string]any{"content": "private-start"})
	edit := f.write(t, ws.ActionMCPEditTaskPlan, map[string]any{"old_text": "start", "new_text": "finish", "expected_version": read().WriteVersion})
	require.Equal(t, "private-finish", read().Content)
	source, err := f.repo.GetLatestTaskPlanRevision(ctx, f.task.ID)
	require.NoError(t, err)
	require.NotNil(t, source)
	f.undo(t, edit)
	require.Equal(t, "private-start", read().Content)
	restored := f.write(t, ws.ActionMCPRestoreTaskPlanRevision, map[string]any{"revision_id": source.ID, "expected_version": read().WriteVersion, "expected_revision_version": service.PlanRevisionVersion(source)})
	require.Equal(t, "private-finish", read().Content)
	f.undo(t, restored)
	require.Equal(t, "private-start", read().Content)
}

func TestContentChangeUndoProtectsFeedbackAndOwnership(t *testing.T) {
	ctx := context.Background()
	f := newContentFixture(t)
	f.principal.WorkspaceID = "foreign"
	assertWSError(t, f.send(t, ws.ActionMCPCreateTaskPlan, map[string]any{"content": "private-plan"}), ws.ErrorCodeForbidden)
	f.principal.WorkspaceID = f.task.WorkspaceID
	assertWSError(t, f.send(t, ws.ActionMCPWriteTaskDocument, map[string]any{"document_key": "brief", "content": "private-text", "caller_task_id": f.task.ID}), ws.ErrorCodeForbidden)
	change := f.write(t, ws.ActionMCPCreateTaskPlan, map[string]any{"content": "private-plan"})
	_, err := f.repo.CreateTaskPlanComment(ctx, &models.TaskPlanComment{ID: "review", TaskID: f.task.ID, PlanID: change.ResourceID, Body: "please revise", SelectedText: "private", AnchorTo: 7})
	require.NoError(t, err)
	_, err = f.handlers.workflowCtrl.UndoChange(ctx, f.task.WorkspaceID, change.ID)
	var conflict *wf.ChangeConflictError
	require.ErrorAs(t, err, &conflict)
	require.Equal(t, "private-plan", f.body(t, ws.ActionMCPCreateTaskPlan))
}
