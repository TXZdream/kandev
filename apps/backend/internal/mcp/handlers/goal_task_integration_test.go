package handlers

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/kandev/kandev/internal/auth/authn"
	"github.com/kandev/kandev/internal/authz"
	mcpprofile "github.com/kandev/kandev/internal/mcp/profile"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/task/models"
	taskrepo "github.com/kandev/kandev/internal/task/repository/sqlite"
	"github.com/kandev/kandev/internal/task/service"
	ws "github.com/kandev/kandev/pkg/websocket"
)

type goalTaskFixture struct {
	h         *Handlers
	repo      *taskrepo.Repository
	workspace *models.Workspace
	ctx       context.Context
}

func newGoalTaskFixture(t *testing.T, repoNames ...string) goalTaskFixture {
	t.Helper()
	ctx := context.Background()
	svc, repo := newTestTaskService(t)
	profile := "profile-default"
	workspace := &models.Workspace{ID: "goal-workspace", Name: "Goal", DefaultAgentProfileID: &profile}
	require.NoError(t, repo.CreateWorkspace(ctx, workspace))
	require.NoError(t, repo.CreateWorkflow(ctx, &models.Workflow{ID: "goal-workflow", WorkspaceID: workspace.ID, Name: "Development"}))
	for _, name := range repoNames {
		require.NoError(t, repo.CreateRepository(ctx, &models.Repository{
			ID: "repo-" + name, WorkspaceID: workspace.ID, Name: name, DefaultBranch: "main",
		}))
	}
	assistant, err := svc.CreateTask(ctx, &service.CreateTaskRequest{
		WorkspaceID: workspace.ID, Title: "Assistant", IsEphemeral: true,
	})
	require.NoError(t, err)
	require.NoError(t, repo.CreateTaskSession(ctx, &models.TaskSession{
		ID: "assistant-session", TaskID: assistant.Task.ID, IsPrimary: true,
		State: models.TaskSessionStateWaitingForInput,
	}))
	h := NewHandlers(svc, nil, nil, nil, nil, repo, repo, nil, nil, nil, nil, nil, testLogger(t))
	return goalTaskFixture{
		h: h, repo: repo, workspace: workspace,
		ctx: mcpTestKanbanContext(ctx, workspace.ID, assistant.Task.ID, "assistant-session"),
	}
}

func (f goalTaskFixture) call(t *testing.T, repositoryID string) GoalTaskResolution {
	t.Helper()
	resp, err := f.h.handleCreateTaskFromGoal(f.ctx, makeWSMessage(t, ws.ActionMCPCreateTaskFromGoal, map[string]any{
		"source_task_id": "forged-task", "title": "Health check", "goal": "Add a health-check endpoint",
		"repository_id": repositoryID, "start_agent": false,
	}))
	require.NoError(t, err)
	require.Equal(t, ws.MessageTypeResponse, resp.Type, string(resp.Payload))
	var result struct {
		GoalTaskResolution
		Task struct {
			ID           string `json:"id"`
			Repositories []struct {
				RepositoryID string `json:"repository_id"`
			} `json:"repositories"`
		} `json:"task"`
	}
	require.NoError(t, json.Unmarshal(resp.Payload, &result))
	if result.Status == GoalTaskResolved {
		require.NotEmpty(t, result.Task.ID)
		require.Len(t, result.Task.Repositories, 1)
		require.Equal(t, result.Repository.ID, result.Task.Repositories[0].RepositoryID)
	} else {
		require.Empty(t, result.Task.ID, "an unresolved goal creates nothing")
	}
	return result.GoalTaskResolution
}

func TestCreateTaskFromGoal_SingleRepositoryCreatesTask(t *testing.T) {
	f := newGoalTaskFixture(t, "api")
	got := f.call(t, "")
	require.Equal(t, GoalTaskResolved, got.Status)
	require.Equal(t, f.workspace.ID, got.WorkspaceID, "the workspace comes from the authenticated assistant task")
	require.Equal(t, goalChoiceOnly, got.Repository.Reason)
	require.Equal(t, "goal-workflow", got.Workflow.ID)
	require.Equal(t, "profile-default", got.AgentProfileID)
}

func TestCreateTaskFromGoal_TwoRepositoriesAskThenReuseLastUsed(t *testing.T) {
	f := newGoalTaskFixture(t, "api", "web")
	first := f.call(t, "")
	require.Equal(t, GoalTaskAmbiguous, first.Status)
	require.Len(t, first.Candidates, 2)

	answered := f.call(t, "repo-web")
	require.Equal(t, GoalTaskResolved, answered.Status)
	require.Equal(t, "repo-web", answered.Repository.ID)

	stale := f.call(t, "repo-disconnected")
	require.Equal(t, GoalTaskAmbiguous, stale.Status)
	require.Len(t, stale.Candidates, 2)
	next := f.call(t, "")
	require.Equal(t, GoalTaskResolved, next.Status)
	require.Equal(t, "repo-web", next.Repository.ID)
	require.Equal(t, goalChoiceRecent, next.Repository.Reason)
}

func TestCreateTaskFromGoalChecksCallerBeforeReturningCandidates(t *testing.T) {
	f := newGoalTaskFixture(t, "api", "web")
	caller, ok := mcpscope.PrincipalFromContext(f.ctx)
	require.True(t, ok)
	task := &models.Task{ID: "ordinary", Title: "Ordinary", WorkspaceID: caller.WorkspaceID, WorkflowID: "goal-workflow"}
	require.NoError(t, f.repo.CreateTask(t.Context(), task))
	require.NoError(t, f.repo.CreateTaskSession(t.Context(), &models.TaskSession{ID: "task-session", TaskID: task.ID, State: models.TaskSessionStateRunning}))
	_, err := f.repo.DB().ExecContext(t.Context(), "UPDATE workspaces SET owner_id = ? WHERE id = ?", "owner", caller.WorkspaceID)
	require.NoError(t, err)
	require.NoError(t, f.repo.UpsertWorkspaceMember(t.Context(), &models.WorkspaceMember{WorkspaceID: caller.WorkspaceID, UserID: "reader", Role: string(authz.WorkspaceRoleViewer)}))
	viewer := authn.WithIdentity(f.ctx, authn.Identity{UserID: "reader", Role: authn.RoleMember})
	for _, tc := range []struct {
		name    string
		ctx     context.Context
		session string
	}{
		{"missing caller", t.Context(), ""},
		{"viewer", viewer, ""},
		{"ordinary task", mcpTestKanbanContext(t.Context(), caller.WorkspaceID, task.ID, "task-session"), ""},
		{"foreign session", f.ctx, "other-session"},
		{"wrong workspace", mcpTestKanbanContext(t.Context(), "other", caller.CallerTaskID, caller.CallerSessionID), ""},
		{"no matching session", mcpTestKanbanContext(t.Context(), caller.WorkspaceID, caller.CallerTaskID, "gone"), ""},
	} {
		t.Run(tc.name, func(t *testing.T) {
			resp, err := f.h.handleCreateTaskFromGoal(tc.ctx, makeWSMessage(t, ws.ActionMCPCreateTaskFromGoal, map[string]any{
				"source_task_id": caller.CallerTaskID, "source_session_id": tc.session, "title": "Health check", "goal": "Check health",
			}))
			require.NoError(t, err)
			require.Equal(t, ws.MessageTypeError, resp.Type)
			require.NotContains(t, string(resp.Payload), "repo-api")
			require.NotContains(t, string(resp.Payload), "profile-default")
		})
	}
}

func TestCreateTaskFromGoalConfigurationConversation(t *testing.T) {
	f := newGoalTaskFixture(t, "api")
	caller, ok := mcpscope.PrincipalFromContext(f.ctx)
	require.True(t, ok)
	caller.Surface = mcpprofile.SurfaceConfiguration
	f.ctx = mcpscope.WithPrincipal(t.Context(), caller)
	require.Equal(t, GoalTaskResolved, f.call(t, "repo-api").Status)
}
