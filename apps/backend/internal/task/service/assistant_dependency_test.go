package service

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"

	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	wfmodels "github.com/kandev/kandev/internal/workflow/models"
)

func TestAssistantDependencyReceipts(t *testing.T) {
	svc, _ := setupOfficeTest(t)
	svc.SetBlockerRepository(&mockBlockerRepo{})
	j := &recordingChangeJournal{}
	svc.SetWorkflowChangeJournal(j)
	task := mustSeedTask(t, svc, "Publish")
	blocker := mustSeedTask(t, svc, "Review")
	ctx := mcpscope.WithPrincipal(context.Background(), mcpscope.Principal{WorkspaceID: task.WorkspaceID, CallerTaskID: task.ID, CallerSessionID: "session"})
	require.NoError(t, svc.EditAssistantDependency(ctx, task.ID, blocker.ID, true))
	require.NoError(t, svc.EditAssistantDependency(ctx, task.ID, blocker.ID, true))
	added := j.only(t)
	require.Equal(t, wfmodels.ChangeKindTaskDependency, added.Kind)
	require.Contains(t, string(added.After), "Review")
	j.changes = nil
	require.NoError(t, svc.EditAssistantDependency(ctx, task.ID, blocker.ID, false))
	require.NoError(t, svc.EditAssistantDependency(ctx, task.ID, blocker.ID, false))
	removed := j.only(t)
	require.Equal(t, added.ResourceID, removed.ResourceID)
	require.JSONEq(t, string(added.After), string(removed.Before))
	other := mustSeedTask(t, svc, "Legal")
	manual := context.Background()
	require.NoError(t, svc.AddDependency(manual, task.ID, other.ID))
	require.ErrorIs(t, svc.UndoTaskDependency(manual, added), wfmodels.ErrChangeResourceChanged)
	require.NoError(t, svc.UndoTaskDependency(manual, removed))
	require.NoError(t, svc.UndoTaskDependency(manual, added))
	ids, err := svc.GetBlockers(manual, task.ID)
	require.NoError(t, err)
	require.Equal(t, []string{other.ID}, ids)
	require.NoError(t, svc.AddDependency(manual, blocker.ID, task.ID))
	require.ErrorIs(t, svc.UndoTaskDependency(manual, removed), wfmodels.ErrChangeResourceChanged)
	require.Error(t, svc.EditAssistantDependency(ctx, other.ID, blocker.ID, true))
	j.only(t)
}
