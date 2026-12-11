package handlers

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/kandev/kandev/internal/task/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

func goalRepos(names ...string) []*models.Repository {
	repos := make([]*models.Repository, 0, len(names))
	for _, name := range names {
		repos = append(repos, &models.Repository{ID: "repo-" + name, Name: name})
	}
	return repos
}

func goalWorkflows() []*models.Workflow {
	return []*models.Workflow{
		{ID: "wf-hidden", Name: "Improve Kandev", Hidden: true, SortOrder: 0},
		{ID: "wf-review", Name: "Review", SortOrder: 2},
		{ID: "wf-dev", Name: "Development", SortOrder: 1},
	}
}

func goalRecentTask(workflowID, repositoryID string) *models.Task {
	return &models.Task{WorkflowID: workflowID, Repositories: []*models.TaskRepository{{RepositoryID: repositoryID}}}
}

func TestResolveGoalTaskRepositoryOrder(t *testing.T) {
	defaultProfile := "profile-default"
	workspace := &models.Workspace{ID: "ws", DefaultAgentProfileID: &defaultProfile}
	tests := []struct {
		name       string
		in         goalTaskInputs
		status     string
		repository string
		reason     string
		candidates int
	}{
		{"explicit wins over recent", goalTaskInputs{repositoryID: "repo-api", repositories: goalRepos("api", "web"),
			recent: []*models.Task{goalRecentTask("wf-dev", "repo-web")}}, GoalTaskResolved, "repo-api", goalChoiceExplicit, 0},
		{"recent wins over several", goalTaskInputs{repositories: goalRepos("api", "web"),
			recent: []*models.Task{{}, goalRecentTask("wf-dev", "repo-web")}}, GoalTaskResolved, "repo-web", goalChoiceRecent, 0},
		{"single repository", goalTaskInputs{repositories: goalRepos("api")}, GoalTaskResolved, "repo-api", goalChoiceOnly, 0},
		{"unknown explicit falls through", goalTaskInputs{repositoryID: "repo-gone", repositories: goalRepos("api")},
			GoalTaskResolved, "repo-api", goalChoiceOnly, 0},
		{"several without history ask", goalTaskInputs{repositories: goalRepos("api", "web"),
			recent: []*models.Task{goalRecentTask("wf-dev", "repo-deleted")}}, GoalTaskAmbiguous, "", "", 2},
		{"no repository", goalTaskInputs{}, GoalTaskNoRepository, "", "", 0},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			tt.in.workspace = workspace
			tt.in.workflows = goalWorkflows()
			got := resolveGoalTask(tt.in)
			require.Equal(t, tt.status, got.Status)
			assert.Equal(t, "ws", got.WorkspaceID)
			assert.Len(t, got.Candidates, tt.candidates)
			if tt.repository == "" {
				assert.Nil(t, got.Repository)
				assert.Nil(t, got.Workflow, "nothing is resolved past an unresolved repository")
				return
			}
			assert.Equal(t, tt.repository, got.Repository.ID)
			assert.Equal(t, tt.reason, got.Repository.Reason)
			assert.Equal(t, defaultProfile, got.AgentProfileID)
		})
	}
}

func TestResolveGoalTaskWorkflow(t *testing.T) {
	workspace := &models.Workspace{ID: "ws"}
	base := goalTaskInputs{workspace: workspace, repositories: goalRepos("api"), workflows: goalWorkflows()}

	got := resolveGoalTask(base)
	require.Equal(t, GoalTaskResolved, got.Status)
	assert.Equal(t, "wf-dev", got.Workflow.ID, "first visible workflow in sort order")
	assert.Equal(t, goalChoiceDefault, got.Workflow.Reason)
	assert.Empty(t, got.AgentProfileID, "no workspace default leaves the agent to the create policy")

	recent := base
	recent.recent = []*models.Task{goalRecentTask("wf-hidden", "repo-api"), goalRecentTask("wf-review", "repo-api")}
	got = resolveGoalTask(recent)
	assert.Equal(t, "wf-review", got.Workflow.ID, "hidden workflows are never reused")
	assert.Equal(t, goalChoiceRecent, got.Workflow.Reason)

	none := base
	none.workflows = []*models.Workflow{{ID: "wf-hidden", Hidden: true}}
	got = resolveGoalTask(none)
	assert.Equal(t, GoalTaskNoWorkflow, got.Status)
}

func TestGoalTaskHandlerFollowsFeatureGate(t *testing.T) {
	for _, enabled := range []bool{false, true} {
		h := NewHandlers(nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, testLogger(t))
		h.SetGoalTaskEnabled(enabled)
		d := ws.NewDispatcher()
		h.RegisterHandlers(d)
		assert.Equal(t, enabled, d.HasHandler(ws.ActionMCPCreateTaskFromGoal))
	}
}

func TestGoalCreatePayloadCarriesResolvedChoices(t *testing.T) {
	start := false
	payload := goalCreatePayload(
		createTaskFromGoalRequest{SourceTaskID: "assistant", SourceSessionID: "session", Title: " Health check ", Goal: " Add a health-check endpoint ", StartAgent: &start},
		GoalTaskResolution{WorkspaceID: "ws", AgentProfileID: "profile", Repository: goalChoice("repo-api", "api", goalChoiceOnly), Workflow: goalChoice("wf-dev", "Development", goalChoiceDefault)},
	)
	assert.JSONEq(t, `{
		"workspace_id": "ws", "workflow_id": "wf-dev", "title": "Health check",
		"description": "Add a health-check endpoint", "agent_profile_id": "profile",
		"source_task_id": "assistant", "source_session_id": "session", "start_agent": false,
		"repositories": [{"repository_id": "repo-api"}]
	}`, string(payload))
}
