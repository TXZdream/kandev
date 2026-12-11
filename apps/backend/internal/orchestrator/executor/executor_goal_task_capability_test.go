package executor

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"

	mcpprofile "github.com/kandev/kandev/internal/mcp/profile"
	"github.com/kandev/kandev/internal/task/models"
)

func TestResolveTaskSessionMCPProfile_GoalTaskOnlyForAssistantWithFeature(t *testing.T) {
	tests := []struct {
		name       string
		task       *models.Task
		configMode bool
		expect     bool
	}{
		{name: "assistant conversation", task: &models.Task{ID: "assistant", IsEphemeral: true}, expect: true},
		{name: "assistant configuration chat", task: &models.Task{ID: "config", IsEphemeral: true}, configMode: true, expect: true},
		{name: "kanban task", task: &models.Task{ID: "kanban"}, expect: false},
		{name: "office conversation", task: &models.Task{ID: "office", IsEphemeral: true, IsFromOffice: true}, expect: false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			repo := newMockRepository()
			session := &models.TaskSession{ID: "session", TaskID: tt.task.ID}
			if tt.configMode {
				session.Metadata = map[string]interface{}{"config_mode": true}
			}
			repo.tasks[tt.task.ID] = tt.task
			repo.sessions[session.ID] = session
			exec := newTestExecutor(t, &mockAgentManager{}, repo)

			exec.SetGoalTaskEnabled(true)
			profile, err := exec.ResolveTaskSessionMCPProfile(context.Background(), tt.task.ID, session, true)
			require.NoError(t, err)
			require.Equal(t, tt.expect, profile.HasCapability(mcpprofile.CapabilityGoalTask))

			exec.SetGoalTaskEnabled(false)
			profile, err = exec.ResolveTaskSessionMCPProfile(context.Background(), tt.task.ID, session, true)
			require.NoError(t, err)
			require.False(t, profile.HasCapability(mcpprofile.CapabilityGoalTask))
		})
	}
}
