package handlers

import (
	"context"
	"encoding/json"
	"strings"

	"go.uber.org/zap"

	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/task/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

// Goal-to-task resolution outcomes.
const (
	GoalTaskResolved     = "resolved"
	GoalTaskAmbiguous    = "ambiguous"
	GoalTaskNoRepository = "no_repository"
	GoalTaskNoWorkflow   = "no_workflow"
)

// Reasons a repository or workflow was chosen.
const (
	goalChoiceExplicit = "explicit"
	goalChoiceRecent   = "recent"
	goalChoiceOnly     = "only"
	goalChoiceDefault  = "default"
)

// goalTaskRecentWindow bounds how many recently updated tasks are scanned for
// the last repository and workflow used in the workspace.
const goalTaskRecentWindow = 20

// GoalTaskChoice is one resolved or candidate option.
type GoalTaskChoice struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	Reason string `json:"reason,omitempty"`
}

// GoalTaskResolution is the result of resolving a goal's task defaults.
type GoalTaskResolution struct {
	Status         string           `json:"status"`
	WorkspaceID    string           `json:"workspace_id"`
	Repository     *GoalTaskChoice  `json:"repository,omitempty"`
	Workflow       *GoalTaskChoice  `json:"workflow,omitempty"`
	AgentProfileID string           `json:"agent_profile_id,omitempty"`
	Candidates     []GoalTaskChoice `json:"candidates,omitempty"`
}

type goalTaskInputs struct {
	workspace    *models.Workspace
	repositoryID string
	repositories []*models.Repository
	workflows    []*models.Workflow
	recent       []*models.Task
}

// resolveGoalTask picks repository, workflow, and agent profile for a goal.
// Repository: the explicit ID, else the one most recently used in the
// workspace, else the single connected one; several candidates and no history
// return ambiguous instead of guessing. Workflow: the most recently used, else
// the first visible one in sort order.
func resolveGoalTask(in goalTaskInputs) GoalTaskResolution {
	out := GoalTaskResolution{WorkspaceID: in.workspace.ID}
	if in.workspace.DefaultAgentProfileID != nil {
		out.AgentProfileID = *in.workspace.DefaultAgentProfileID
	}
	repo, candidates := pickGoalRepository(in)
	if repo == nil {
		out.Status = GoalTaskNoRepository
		if len(candidates) > 0 {
			out.Status = GoalTaskAmbiguous
			out.Candidates = candidates
		}
		return out
	}
	out.Repository = repo
	out.Workflow = pickGoalWorkflow(in)
	if out.Workflow == nil {
		out.Status = GoalTaskNoWorkflow
		return out
	}
	out.Status = GoalTaskResolved
	return out
}

func pickGoalRepository(in goalTaskInputs) (*GoalTaskChoice, []GoalTaskChoice) {
	byID := make(map[string]*models.Repository, len(in.repositories))
	for _, repo := range in.repositories {
		byID[repo.ID] = repo
	}
	if repo := byID[strings.TrimSpace(in.repositoryID)]; repo != nil {
		return goalChoice(repo.ID, repo.Name, goalChoiceExplicit), nil
	}
	for _, task := range in.recent {
		for _, taskRepo := range task.Repositories {
			if repo := byID[taskRepo.RepositoryID]; repo != nil {
				return goalChoice(repo.ID, repo.Name, goalChoiceRecent), nil
			}
		}
	}
	if len(in.repositories) == 1 {
		repo := in.repositories[0]
		return goalChoice(repo.ID, repo.Name, goalChoiceOnly), nil
	}
	candidates := make([]GoalTaskChoice, 0, len(in.repositories))
	for _, repo := range in.repositories {
		candidates = append(candidates, GoalTaskChoice{ID: repo.ID, Name: repo.Name})
	}
	return nil, candidates
}

func pickGoalWorkflow(in goalTaskInputs) *GoalTaskChoice {
	visible := make(map[string]*models.Workflow, len(in.workflows))
	var first *models.Workflow
	for _, wf := range in.workflows {
		if wf.Hidden {
			continue
		}
		visible[wf.ID] = wf
		if first == nil || wf.SortOrder < first.SortOrder {
			first = wf
		}
	}
	for _, task := range in.recent {
		if wf := visible[task.WorkflowID]; wf != nil {
			return goalChoice(wf.ID, wf.Name, goalChoiceRecent)
		}
	}
	if first == nil {
		return nil
	}
	return goalChoice(first.ID, first.Name, goalChoiceDefault)
}

func goalChoice(id, name, reason string) *GoalTaskChoice {
	return &GoalTaskChoice{ID: id, Name: name, Reason: reason}
}

type createTaskFromGoalRequest struct {
	SourceTaskID    string `json:"source_task_id"`
	SourceSessionID string `json:"source_session_id"`
	Title           string `json:"title"`
	Goal            string `json:"goal"`
	RepositoryID    string `json:"repository_id"`
	StartAgent      *bool  `json:"start_agent"`
}

// GoalTaskResult is the create_task_from_goal response: the resolution, plus
// the created task when the status is resolved.
type GoalTaskResult struct {
	GoalTaskResolution
	Task json.RawMessage `json:"task,omitempty"`
}

// handleCreateTaskFromGoal resolves the defaults for a goal typed into the
// workspace assistant and creates the task. The workspace is the calling
// assistant task's. Unresolved choices return without creating anything.
func (h *Handlers) handleCreateTaskFromGoal(ctx context.Context, msg *ws.Message) (*ws.Message, error) {
	var req createTaskFromGoalRequest
	if err := json.Unmarshal(msg.Payload, &req); err != nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeBadRequest, "Invalid payload: "+err.Error(), nil)
	}
	if principal, ok := mcpscope.PrincipalFromContext(ctx); ok && principal.CallerTaskID != "" {
		req.SourceTaskID = principal.CallerTaskID
	}
	if req.SourceTaskID == "" || strings.TrimSpace(req.Title) == "" || strings.TrimSpace(req.Goal) == "" {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "source_task_id, title, and goal are required", nil)
	}
	inputs, err := h.loadGoalTaskInputs(ctx, req)
	if err != nil {
		h.logger.Warn("failed to resolve task goal", zap.String("source_task_id", req.SourceTaskID), zap.Error(err))
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeNotFound, "the assistant's workspace could not be read", nil)
	}
	resolution := resolveGoalTask(inputs)
	if resolution.Status != GoalTaskResolved {
		return ws.NewResponse(msg.ID, msg.Action, GoalTaskResult{GoalTaskResolution: resolution})
	}
	created, err := h.handleCreateTask(ctx, &ws.Message{
		ID: msg.ID, Action: ws.ActionMCPCreateTask, Payload: goalCreatePayload(req, resolution),
	})
	if err != nil || created == nil || created.Type == ws.MessageTypeError {
		if created != nil {
			created.Action = msg.Action
		}
		return created, err
	}
	return ws.NewResponse(msg.ID, msg.Action, GoalTaskResult{GoalTaskResolution: resolution, Task: created.Payload})
}

func goalCreatePayload(req createTaskFromGoalRequest, resolution GoalTaskResolution) json.RawMessage {
	payload := map[string]any{
		"workspace_id":     resolution.WorkspaceID,
		"workflow_id":      resolution.Workflow.ID,
		"title":            strings.TrimSpace(req.Title),
		"description":      strings.TrimSpace(req.Goal),
		"agent_profile_id": resolution.AgentProfileID,
		"source_task_id":   req.SourceTaskID,
		"repositories":     []map[string]string{{"repository_id": resolution.Repository.ID}},
	}
	if req.SourceSessionID != "" {
		payload["source_session_id"] = req.SourceSessionID
	}
	if req.StartAgent != nil {
		payload["start_agent"] = *req.StartAgent
	}
	data, _ := json.Marshal(payload)
	return data
}

func (h *Handlers) loadGoalTaskInputs(ctx context.Context, req createTaskFromGoalRequest) (goalTaskInputs, error) {
	source, err := h.taskSvc.GetTask(ctx, req.SourceTaskID)
	if err != nil {
		return goalTaskInputs{}, err
	}
	workspace, err := h.taskSvc.GetWorkspace(ctx, source.WorkspaceID)
	if err != nil {
		return goalTaskInputs{}, err
	}
	repos, err := h.taskSvc.ListRepositories(ctx, workspace.ID)
	if err != nil {
		return goalTaskInputs{}, err
	}
	workflows, err := h.taskSvc.ListWorkflows(ctx, workspace.ID, false)
	if err != nil {
		return goalTaskInputs{}, err
	}
	recent, _, err := h.taskSvc.ListTasksByWorkspace(
		ctx, workspace.ID, "", "", "", 1, goalTaskRecentWindow, "", false, false, false, true,
	)
	if err != nil {
		return goalTaskInputs{}, err
	}
	return goalTaskInputs{
		workspace:    workspace,
		repositoryID: req.RepositoryID,
		repositories: repos,
		workflows:    workflows,
		recent:       recent,
	}, nil
}
