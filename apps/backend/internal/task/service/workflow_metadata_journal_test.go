package service

import (
	"context"
	"testing"

	mcpprofile "github.com/kandev/kandev/internal/mcp/profile"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	wfmodels "github.com/kandev/kandev/internal/workflow/models"
	"github.com/stretchr/testify/require"
)

func TestWorkflowMetadataReceipt(t *testing.T) {
	svcs, gates, _ := workflowPatchServices(t)
	s := svcs[0]
	s.workflows = fencedWorkflowBarrier{gates[0]}
	journal := &recordingChangeJournal{}
	s.SetWorkflowChangeJournal(journal)
	ctx := mcpscope.WithPrincipal(context.Background(), mcpscope.Principal{WorkspaceID: "workflow-ws", Surface: mcpprofile.SurfaceKanbanTask, CallerTaskID: "t", CallerSessionID: "s"})
	name := "New workflow"
	description := ""
	req := &UpdateWorkflowRequest{Name: &name, Description: &description}
	for range 2 {
		_, err := s.UpdateWorkflow(ctx, "workflow-fields", req)
		require.NoError(t, err)
	}
	change := journal.only(t)
	require.Equal(t, "workflow.update", string(change.Kind))
	require.Equal(t, "workflow-fields", change.ContainerID)
	require.NotContains(t, string(change.Before), "before prompt")
	require.Contains(t, string(change.After), "New workflow")
	later := "later prompt"
	_, err := svcs[1].UpdateWorkflow(context.Background(), change.ResourceID, &UpdateWorkflowRequest{Prompt: &later})
	require.NoError(t, err)
	require.NoError(t, s.UndoWorkflowMetadata(ctx, change))
	got, err := s.GetWorkflow(ctx, change.ResourceID)
	require.NoError(t, err)
	require.Equal(t, "before name", got.Name)
	require.Equal(t, "keep description", got.Description)
	require.Equal(t, later, got.Prompt)
	require.ErrorIs(t, s.UndoWorkflowMetadata(ctx, change), wfmodels.ErrChangeResourceChanged)
	require.Len(t, journal.changes, 1)
	foreign := mcpscope.WithPrincipal(ctx, mcpscope.Principal{WorkspaceID: "other", CallerTaskID: "t", CallerSessionID: "s", Surface: mcpprofile.SurfaceKanbanTask})
	_, err = s.UpdateWorkflow(foreign, change.ResourceID, req)
	require.Error(t, err)
}
