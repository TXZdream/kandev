package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"testing"
	"time"

	mcpprofile "github.com/kandev/kandev/internal/mcp/profile"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/task/models"
	v1 "github.com/kandev/kandev/pkg/api/v1"
	ws "github.com/kandev/kandev/pkg/websocket"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type taskChangeRequestRecorder struct {
	links     []TaskChangeLink
	operation string
	request   TaskChangeLinkRequest
	err       error
}

type richTaskChangeRequestRecorder struct {
	*taskChangeRequestRecorder
	result TaskChangeLinkMutationResult
}

func (r *richTaskChangeRequestRecorder) ManageTaskChangeRequest(
	_ context.Context, req TaskChangeLinkRequest,
) (TaskChangeLinkMutationResult, error) {
	r.operation, r.request = req.Operation, req
	if r.err != nil {
		return r.result, r.err
	}
	return r.result, nil
}

func (r *taskChangeRequestRecorder) LinkTaskChange(_ context.Context, req TaskChangeLinkRequest) ([]TaskChangeLink, error) {
	r.operation, r.request = "link", req
	if r.err != nil {
		return nil, r.err
	}
	return []TaskChangeLink{req.Link}, nil
}

func (r *taskChangeRequestRecorder) UnlinkTaskChange(_ context.Context, req TaskChangeLinkRequest) ([]TaskChangeLink, error) {
	r.operation, r.request = "unlink", req
	if r.err != nil {
		return nil, r.err
	}
	return nil, nil
}

func (r *taskChangeRequestRecorder) ReplaceTaskChange(_ context.Context, req TaskChangeLinkRequest) ([]TaskChangeLink, error) {
	r.operation, r.request = "replace", req
	if r.err != nil {
		return nil, r.err
	}
	return []TaskChangeLink{req.Link}, nil
}

func (r *taskChangeRequestRecorder) ListTaskChanges(context.Context, string) ([]TaskChangeLink, error) {
	return r.links, nil
}

func TestManageTaskChangeRequestDispatchesWithTrustedCaller(t *testing.T) {
	for _, tc := range []struct{ action, op string }{
		{ws.ActionMCPManageTaskChangeRequest, "link"},
		{ws.ActionMCPManageTaskChangeRequest, "unlink"},
		{ws.ActionMCPManageTaskChangeRequest, "replace"},
		{ws.ActionMCPLinkTaskPR, "link"},
		{ws.ActionMCPUnlinkTaskPR, "unlink"},
		{ws.ActionMCPReplaceTaskPR, "replace"},
	} {
		t.Run(tc.action+"/"+tc.op, func(t *testing.T) {
			svc, repo, caller, target := newWorkspaceSourceAuthorizationFixture(t)
			ctx := context.Background()
			require.NoError(t, repo.CreateTaskSession(ctx, &models.TaskSession{ID: "link-session", TaskID: caller.ID}))
			p := mcpscope.Principal{WorkspaceID: caller.WorkspaceID, CallerTaskID: caller.ID, CallerSessionID: "link-session", Surface: mcpprofile.SurfaceKanbanTask}
			f := newHoldFixture(t)
			f.handlers.taskSvc = svc
			f.handlers.sessionRepo = repo
			recorder := &taskChangeRequestRecorder{}
			f.handlers.SetTaskChangeLinkService(recorder)
			link := TaskChangeLink{Provider: "gitlab", RepositoryID: "repository-sources", Number: 42}
			args := map[string]any{"task_id": target.ID, "caller_task_id": caller.ID, "provider": link.Provider, "repository_id": link.RepositoryID, "number": link.Number}
			if tc.action == ws.ActionMCPManageTaskChangeRequest {
				args["operation"] = tc.op
			}
			old := TaskChangeLink{Provider: "gitlab", RepositoryID: "detached-repo", Number: 41}
			switch tc.op {
			case taskChangeOperationReplace:
				args["old_provider"], args["old_repository_id"], args["old_number"] = old.Provider, old.RepositoryID, old.Number
				recorder.links = []TaskChangeLink{old}
			case taskChangeOperationUnlink:
				recorder.links = []TaskChangeLink{link}
			}
			send := func() *ws.Message {
				resp, err := f.dispatcher.Dispatch(mcpscope.WithPrincipal(ctx, p), makeWSMessage(t, tc.action, args))
				require.NoError(t, err)
				return resp
			}
			id := holdIDFrom(t, send())
			require.Empty(t, recorder.operation)
			held, err := f.handlers.workflowSvc.GetHold(ctx, id)
			require.NoError(t, err)
			require.Equal(t, target.ID, held.Affected[0].ID)
			require.Contains(t, held.Affected[len(held.Affected)-1].Name, "!42")
			if tc.op == "replace" {
				require.Contains(t, held.Affected[1].Name, "!41")
				recorder.links = nil
				stale, err := f.handlers.ConfirmHold(ctx, p.WorkspaceID, id)
				require.NoError(t, err)
				require.Equal(t, "failed", string(stale.Status))
				recorder.links = []TaskChangeLink{old}
			} else {
				_, err = f.handlers.CancelHold(ctx, p.WorkspaceID, id)
				require.NoError(t, err)
			}
			require.Empty(t, recorder.operation)
			done, err := f.handlers.ConfirmHold(ctx, p.WorkspaceID, holdIDFrom(t, send()))
			require.NoError(t, err)
			require.Equal(t, "confirmed", string(done.Status))
			require.Equal(t, tc.op, recorder.operation)
			require.Equal(t, target.ID, recorder.request.TaskID)
			require.Equal(t, link, recorder.request.Link)
			if tc.op == "replace" {
				require.Equal(t, &old, recorder.request.Old)
			}
		})
	}
}

func TestManageTaskChangeRequestCarriesFailureState(t *testing.T) {
	svc, repo := newTestTaskService(t)
	now := time.Now().UTC()
	require.NoError(t, repo.CreateWorkspace(context.Background(), &models.Workspace{
		ID: "workspace-1", Name: "Workspace", CreatedAt: now, UpdatedAt: now,
	}))
	for _, task := range []*models.Task{
		{ID: "task-target", WorkspaceID: "workspace-1", Title: "Target", State: v1.TaskStateTODO, CreatedAt: now, UpdatedAt: now},
		{ID: "task-caller", WorkspaceID: "workspace-1", Title: "Caller", State: v1.TaskStateTODO, CreatedAt: now, UpdatedAt: now},
	} {
		require.NoError(t, repo.CreateTask(context.Background(), task))
	}
	recorder := &taskChangeRequestRecorder{err: errors.New("old unlink failed; rollback failed")}
	h := NewHandlers(svc, nil, nil, nil, nil, repo, repo, nil, nil, nil, nil, nil, testLogger(t))
	h.SetTaskChangeLinkService(recorder)
	ctx := mcpscope.WithPrincipal(context.Background(), mcpscope.Principal{
		WorkspaceID: "workspace-1", CallerTaskID: "task-caller", CallerSessionID: "session-1",
		Surface: mcpprofile.SurfaceKanbanTask,
	})
	msg := makeWSMessage(t, ws.ActionMCPManageTaskChangeRequest, map[string]interface{}{
		"operation": "replace", "task_id": "task-target", "caller_task_id": "task-caller",
		"provider": "gitlab", "repository_id": "repo-new", "number": 42,
		"old_provider": "gitlab", "old_repository_id": "repo-old", "old_number": 7,
	})

	response, err := h.handleManageTaskChangeRequest(ctx, msg)
	require.NoError(t, err)
	require.NotNil(t, response)
	var errorPayload ws.ErrorPayload
	require.NoError(t, json.Unmarshal(response.Payload, &errorPayload))
	assert.Equal(t, ws.ErrorCodeValidation, errorPayload.Code)
	assert.Equal(t, "task change request operation failed", errorPayload.Details["operation_error"])
	assert.NotContains(t, errorPayload.Details["operation_error"], "old unlink failed")
}

func TestManageTaskChangeRequestRichServiceReceivesOldIdentity(t *testing.T) {
	svc, repo := newTestTaskService(t)
	now := time.Now().UTC()
	require.NoError(t, repo.CreateWorkspace(context.Background(), &models.Workspace{
		ID: "workspace-1", Name: "Workspace", CreatedAt: now, UpdatedAt: now,
	}))
	for _, task := range []*models.Task{
		{ID: "task-target", WorkspaceID: "workspace-1", Title: "Target", State: v1.TaskStateTODO, CreatedAt: now, UpdatedAt: now},
		{ID: "task-caller", WorkspaceID: "workspace-1", Title: "Caller", State: v1.TaskStateTODO, CreatedAt: now, UpdatedAt: now},
	} {
		require.NoError(t, repo.CreateTask(context.Background(), task))
	}
	recorder := &richTaskChangeRequestRecorder{
		taskChangeRequestRecorder: &taskChangeRequestRecorder{},
		result: TaskChangeLinkMutationResult{
			TaskID: "task-target", Links: []TaskChangeLink{{Provider: "gitlab", RepositoryID: "repo-new", Number: 42}}, StateKnown: true,
		},
	}
	h := NewHandlers(svc, nil, nil, nil, nil, repo, repo, nil, nil, nil, nil, nil, testLogger(t))
	h.SetTaskChangeLinkService(recorder)
	ctx := mcpscope.WithPrincipal(context.Background(), mcpscope.Principal{
		WorkspaceID: "workspace-1", CallerTaskID: "task-caller", CallerSessionID: "session-1",
		Surface: mcpprofile.SurfaceKanbanTask,
	})
	msg := makeWSMessage(t, ws.ActionMCPManageTaskChangeRequest, map[string]interface{}{
		"operation": "replace", "task_id": "task-target", "caller_task_id": "task-caller",
		"provider": "gitlab", "repository_id": "repo-new", "number": 42,
		"old_provider": "gitlab", "old_repository_id": "repo-old", "old_number": 7,
	})

	response, err := h.handleManageTaskChangeRequest(ctx, msg)
	require.NoError(t, err)
	require.NotNil(t, response)
	assert.Equal(t, ws.MessageTypeResponse, response.Type)
	require.NotNil(t, recorder.request.Old)
	assert.Equal(t, TaskChangeLink{Provider: "gitlab", RepositoryID: "repo-old", Number: 7}, *recorder.request.Old)
	assert.Equal(t, taskChangeOperationReplace, recorder.operation)
}

func TestManageTaskChangeRequestRichServiceReturnsCompensationState(t *testing.T) {
	svc, repo := newTestTaskService(t)
	now := time.Now().UTC()
	require.NoError(t, repo.CreateWorkspace(context.Background(), &models.Workspace{
		ID: "workspace-1", Name: "Workspace", CreatedAt: now, UpdatedAt: now,
	}))
	for _, task := range []*models.Task{
		{ID: "task-target", WorkspaceID: "workspace-1", Title: "Target", State: v1.TaskStateTODO, CreatedAt: now, UpdatedAt: now},
		{ID: "task-caller", WorkspaceID: "workspace-1", Title: "Caller", State: v1.TaskStateTODO, CreatedAt: now, UpdatedAt: now},
	} {
		require.NoError(t, repo.CreateTask(context.Background(), task))
	}
	recorder := &richTaskChangeRequestRecorder{
		taskChangeRequestRecorder: &taskChangeRequestRecorder{err: errors.New("replacement failed")},
		result: TaskChangeLinkMutationResult{
			TaskID: "task-target",
			Links: []TaskChangeLink{
				{Provider: "gitlab", RepositoryID: "repo-old", Number: 7},
				{Provider: "gitlab", RepositoryID: "repo-new", Number: 42},
			},
			OperationError: "task change request operation failed", RollbackError: "task change request rollback could not be completed", StateKnown: true,
		},
	}
	h := NewHandlers(svc, nil, nil, nil, nil, repo, repo, nil, nil, nil, nil, nil, testLogger(t))
	h.SetTaskChangeLinkService(recorder)
	ctx := mcpscope.WithPrincipal(context.Background(), mcpscope.Principal{
		WorkspaceID: "workspace-1", CallerTaskID: "task-caller", CallerSessionID: "session-1",
		Surface: mcpprofile.SurfaceKanbanTask,
	})
	msg := makeWSMessage(t, ws.ActionMCPManageTaskChangeRequest, map[string]interface{}{
		"operation": "replace", "task_id": "task-target", "caller_task_id": "task-caller",
		"provider": "gitlab", "repository_id": "repo-new", "number": 42,
		"old_provider": "gitlab", "old_repository_id": "repo-old", "old_number": 7,
	})

	response, err := h.handleManageTaskChangeRequest(ctx, msg)
	require.NoError(t, err)
	require.NotNil(t, response)
	var errorPayload ws.ErrorPayload
	require.NoError(t, json.Unmarshal(response.Payload, &errorPayload))
	assert.Equal(t, "task change request operation failed", errorPayload.Details["operation_error"])
	assert.Equal(t, "task change request rollback could not be completed", errorPayload.Details["rollback_error"])
	assert.Equal(t, true, errorPayload.Details["state_known"])
	assert.Len(t, errorPayload.Details["links"], 2)
}
