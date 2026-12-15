package service

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"

	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	wfmodels "github.com/kandev/kandev/internal/workflow/models"
)

func TestAssistantSetMetadata(t *testing.T) {
	svc, _, repo := createTestService(t)
	seedSetWorkspace(t, svc, repo)
	set := createFullStackSet(t, svc)
	j := &recordingChangeJournal{}
	svc.SetWorkflowChangeJournal(j)
	manual := context.Background()
	ctx := mcpscope.WithPrincipal(manual, mcpscope.Principal{WorkspaceID: set.WorkspaceID, CallerTaskID: "task", CallerSessionID: "session"})
	name := "  Release  "
	req := &UpdateRepositorySetRequest{Name: &name}
	_, err := svc.UpdateRepositorySet(ctx, set.ID, req)
	require.NoError(t, err)
	_, err = svc.UpdateRepositorySet(ctx, set.ID, req)
	require.NoError(t, err)
	c := j.only(t)
	require.Equal(t, "repository_set.update", string(c.Kind))
	require.NotContains(t, string(c.Before), "web + gateway")
	require.Contains(t, string(c.After), `"name":"Release"`)
	description := "Manual notes"
	_, err = svc.UpdateRepositorySet(manual, set.ID, &UpdateRepositorySetRequest{Description: &description})
	require.NoError(t, err)
	require.NoError(t, svc.UndoRepositorySetMetadata(manual, c))
	got, err := svc.GetRepositorySet(manual, set.ID)
	require.NoError(t, err)
	require.Equal(t, set.Name, got.Name)
	require.Equal(t, description, got.Description)
	require.Equal(t, set.RepositoryIDs(), got.RepositoryIDs())
	require.ErrorIs(t, svc.UndoRepositorySetMetadata(manual, c), wfmodels.ErrChangeResourceChanged)
	j.only(t)
}

func TestAssistantSetMetadataRejectsMixedUndoAfterLaterDescription(t *testing.T) {
	svc, _, repo := createTestService(t)
	seedSetWorkspace(t, svc, repo)
	set := createFullStackSet(t, svc)
	j := &recordingChangeJournal{}
	svc.SetWorkflowChangeJournal(j)
	manual := context.Background()
	p := mcpscope.Principal{WorkspaceID: "foreign", CallerTaskID: "task", CallerSessionID: "session"}
	name, description := "Launch", ""
	patch := &UpdateRepositorySetRequest{Name: &name, Description: &description}
	_, err := svc.UpdateRepositorySet(mcpscope.WithPrincipal(manual, p), set.ID, patch)
	require.Error(t, err)
	require.Empty(t, j.changes)
	p.WorkspaceID = set.WorkspaceID
	_, err = svc.UpdateRepositorySet(mcpscope.WithPrincipal(manual, p), set.ID, patch)
	require.NoError(t, err)
	c := j.only(t)
	require.Contains(t, string(c.After), `"description":""`)
	later := "Later notes"
	_, err = svc.UpdateRepositorySet(manual, set.ID, &UpdateRepositorySetRequest{Description: &later})
	require.NoError(t, err)
	require.ErrorIs(t, svc.UndoRepositorySetMetadata(manual, c), wfmodels.ErrChangeResourceChanged)
	got, err := svc.GetRepositorySet(manual, set.ID)
	require.NoError(t, err)
	require.Equal(t, name, got.Name)
	require.Equal(t, later, got.Description)
}
