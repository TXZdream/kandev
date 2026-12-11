package mcp

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	mcpprofile "github.com/kandev/kandev/internal/mcp/profile"
	ws "github.com/kandev/kandev/pkg/websocket"
)

func newGoalTaskTestServer(t *testing.T, backend BackendClient, surface mcpprofile.Surface) *Server {
	t.Helper()
	return NewWithProfile(backend, "session-1", "assistant-task", 10005, newTestLogger(t), "", false,
		mcpprofile.New(surface, []mcpprofile.Capability{mcpprofile.CapabilityGoalTask}, nil))
}

func TestGoalTaskTool_RegisteredOnlyWithCapability(t *testing.T) {
	assert.NotContains(t, newTestServer(t, &testBackend{}).mcpServer.ListTools(), "create_task_from_goal_kandev")
	for _, surface := range []mcpprofile.Surface{mcpprofile.SurfaceKanbanTask, mcpprofile.SurfaceConfiguration} {
		assert.Contains(t, newGoalTaskTestServer(t, &testBackend{}, surface).mcpServer.ListTools(), "create_task_from_goal_kandev")
	}
}

func TestGoalTaskTool_ForwardsCallerAndDropsEchoedPrompt(t *testing.T) {
	backend := &testBackend{response: map[string]interface{}{
		"status": "resolved",
		"task":   map[string]interface{}{"id": "task-1", "description": "Add a health-check endpoint"},
	}}
	s := newGoalTaskTestServer(t, backend, mcpprofile.SurfaceKanbanTask)

	result := callTool(t, s, "create_task_from_goal_kandev", map[string]interface{}{
		"goal": "Add a health-check endpoint", "title": "Health check",
	})

	require.False(t, result.IsError)
	assert.Equal(t, ws.ActionMCPCreateTaskFromGoal, backend.lastAction)
	payload := backend.lastPayload.(map[string]any)
	assert.Equal(t, "assistant-task", payload["source_task_id"])
	assert.Equal(t, "session-1", payload["source_session_id"])
	assert.Equal(t, "", payload["repository_id"])
	assert.NotContains(t, resultText(t, result), "Add a health-check endpoint")
}
