package mcp

import (
	"context"
	"encoding/json"

	"github.com/mark3labs/mcp-go/mcp"
	"github.com/mark3labs/mcp-go/server"

	"github.com/kandev/kandev/internal/task/contract"
	ws "github.com/kandev/kandev/pkg/websocket"
)

const createTaskFromGoalDescription = `Create a Kandev task from a goal the user typed. Kandev picks the repository (the one you pass, else the one most recently used in this workspace, else the only one), the workflow, and the workspace's default agent, then starts the task.
Results by status:
- resolved: show the task title, repository, workflow, and agent. The task has started. Its card lets the user change the workflow.
- ambiguous: create nothing. Ask which repository with ask_user_question_kandev. If the named repository is unavailable, explain that first. For a single replacement offer that repository and Cancel. For more than six candidates ask for a name. Retry only with the repository_id the user chose.
- no_repository or no_workflow: create nothing. Tell the user the workspace needs a repository or workflow first.`

func (s *Server) registerGoalTaskTool() {
	s.mcpServer.AddTool(
		mcp.NewTool("create_task_from_goal_kandev",
			mcp.WithDescription(createTaskFromGoalDescription),
			mcp.WithString("goal", mcp.Required(), mcp.Description("The user's goal, kept in their words. It becomes the task agent's first message.")),
			mcp.WithString("title", mcp.Required(), mcp.MaxLength(contract.TaskTitleMaxLength), mcp.Description("A concise, few-word task title (maximum 60 characters).")),
			mcp.WithString(mcpKeyRepositoryID, mcp.Description("Repository ID when the user named one or answered which. Omit otherwise.")),
		),
		s.wrapHandler("create_task_from_goal_kandev", s.createTaskFromGoalHandler()),
	)
}

func (s *Server) createTaskFromGoalHandler() server.ToolHandlerFunc {
	return func(ctx context.Context, req mcp.CallToolRequest) (*mcp.CallToolResult, error) {
		if s.taskID == "" {
			return mcp.NewToolResultError("create_task_from_goal_kandev needs an assistant conversation"), nil
		}
		goal, err := req.RequireString("goal")
		if err != nil {
			return mcp.NewToolResultError("goal is required"), nil
		}
		title, err := req.RequireString("title")
		if err != nil {
			return mcp.NewToolResultError("title is required"), nil
		}
		payload := map[string]any{
			"source_task_id":   s.taskID,
			"goal":             goal,
			"title":            title,
			mcpKeyRepositoryID: req.GetString(mcpKeyRepositoryID, ""),
		}
		if s.sessionID != "" {
			payload["source_session_id"] = s.sessionID
		}
		var result map[string]any
		if err := s.backend.RequestPayload(ctx, ws.ActionMCPCreateTaskFromGoal, payload, &result); err != nil {
			return mcp.NewToolResultError(err.Error()), nil
		}
		if task, ok := result["task"].(map[string]any); ok {
			delete(task, descriptionArg)
		}
		data, _ := json.MarshalIndent(result, "", "  ")
		return mcp.NewToolResultText(string(data)), nil
	}
}
