package service

import (
	"context"
	"encoding/json"
	"errors"
	"testing"

	"github.com/kandev/kandev/internal/task/models"
	wfmodels "github.com/kandev/kandev/internal/workflow/models"
)

func newWorkspaceDefaultsFixture(t *testing.T) (*Service, *recordingChangeJournal) {
	t.Helper()
	svc, _, repo := createTestService(t)
	if err := repo.CreateWorkspace(context.Background(), &models.Workspace{ID: "ws-defaults", Name: "Delivery"}); err != nil {
		t.Fatalf("create workspace: %v", err)
	}
	journal := &recordingChangeJournal{}
	svc.SetWorkflowChangeJournal(journal)
	return svc, journal
}

func setDefaultAgent(t *testing.T, svc *Service, profileID string) *wfmodels.WorkspaceChange {
	t.Helper()
	_, change, err := svc.UpdateWorkspaceWithChange(context.Background(), "ws-defaults",
		&UpdateWorkspaceRequest{DefaultAgentProfileID: &profileID})
	if err != nil {
		t.Fatalf("UpdateWorkspaceWithChange: %v", err)
	}
	return change
}

// @covers AC-TASKS-COMMAND-CENTER-004.2
func TestWorkspaceDefaultAgentChangeIsJournaledAndUndone(t *testing.T) {
	svc, journal := newWorkspaceDefaultsFixture(t)
	change := setDefaultAgent(t, svc, "profile-a")
	if change == nil || change.Kind != wfmodels.ChangeKindWorkspaceDefaults || change.ResourceID != "ws-defaults" {
		t.Fatalf("change = %+v, want a workspace.defaults change", change)
	}
	var after workspaceDefaultsSnapshot
	if err := json.Unmarshal(change.After, &after); err != nil || after.DefaultAgentProfileID == nil || *after.DefaultAgentProfileID != "profile-a" || after.WorkspaceName != "Delivery" {
		t.Fatalf("after = %+v, %v", after, err)
	}

	if err := svc.UndoWorkspaceDefaults(context.Background(), change); err != nil {
		t.Fatalf("undo: %v", err)
	}
	workspace, _ := svc.workspaces.GetWorkspace(context.Background(), "ws-defaults")
	if defaultAgentID(workspace) != "" {
		t.Fatalf("default agent = %q, want cleared", defaultAgentID(workspace))
	}
	if len(journal.changes) != 1 {
		t.Fatalf("journaled %d changes, want the undo itself unjournaled", len(journal.changes))
	}
	if setDefaultAgent(t, svc, "") != nil {
		t.Fatal("an unchanged default journaled a change")
	}
}

func TestWorkspaceDefaultAgentUndoConflictsAfterALaterChange(t *testing.T) {
	svc, journal := newWorkspaceDefaultsFixture(t)
	profile := "profile-a"
	if _, err := svc.UpdateWorkspace(context.Background(), "ws-defaults", &UpdateWorkspaceRequest{DefaultAgentProfileID: &profile}); err != nil {
		t.Fatal(err)
	}
	first := journal.only(t)
	setDefaultAgent(t, svc, "profile-b")
	if err := svc.UndoWorkspaceDefaults(context.Background(), first); !errors.Is(err, wfmodels.ErrChangeResourceChanged) {
		t.Fatalf("undo after a later change: %v, want ErrChangeResourceChanged", err)
	}
}

func TestWorkspaceSettingsUndoRestoresOnlyChangedFields(t *testing.T) {
	svc, journal := newWorkspaceDefaultsFixture(t)
	ctx := t.Context()
	patch := &UpdateWorkspaceRequest{
		Name: settingsPointer("New team"), Description: settingsPointer("Release work"),
		DefaultExecutorID: settingsPointer("worker"), DefaultConfigAgentProfileID: settingsPointer("config"),
		DefaultEnvironmentID: settingsPointer("dev"), DefaultAgentProfileID: settingsPointer(""),
	}
	if _, err := svc.UpdateWorkspace(ctx, "ws-defaults", patch); err != nil {
		t.Fatal(err)
	}
	change := journal.only(t)
	setDefaultAgent(t, svc, "later")
	if err := svc.UndoWorkspaceDefaults(ctx, change); err != nil {
		t.Fatal(err)
	}
	row, err := svc.workspaces.GetWorkspace(ctx, "ws-defaults")
	if err != nil {
		t.Fatal(err)
	}
	if row.Name != "Delivery" || row.Description != "" || row.DefaultExecutorID != nil || row.DefaultConfigAgentProfileID != nil || row.DefaultEnvironmentID != nil || defaultAgentID(row) != "later" || len(journal.changes) != 2 {
		t.Fatalf("unexpected workspace after undo: %+v, changes: %d", row, len(journal.changes))
	}
}

func TestWorkspaceSettingsUndoRejectsEntireMixedEditOnConflict(t *testing.T) {
	svc, journal := newWorkspaceDefaultsFixture(t)
	ctx := t.Context()
	_, err := svc.UpdateWorkspace(ctx, "ws-defaults", &UpdateWorkspaceRequest{DefaultAgentProfileID: settingsPointer("task"), DefaultEnvironmentID: settingsPointer("dev")})
	if err != nil {
		t.Fatal(err)
	}
	change := journal.only(t)
	if _, err = svc.UpdateWorkspace(ctx, "ws-defaults", &UpdateWorkspaceRequest{DefaultEnvironmentID: settingsPointer("prod")}); err != nil {
		t.Fatal(err)
	}
	if err = svc.UndoWorkspaceDefaults(ctx, change); !errors.Is(err, wfmodels.ErrChangeResourceChanged) {
		t.Fatalf("undo: %v", err)
	}
	row, err := svc.workspaces.GetWorkspace(ctx, "ws-defaults")
	if err != nil || defaultAgentID(row) != "task" || row.DefaultEnvironmentID == nil || *row.DefaultEnvironmentID != "prod" {
		t.Fatalf("partial undo: %+v, %v", row, err)
	}
}

func defaultAgentID(workspace *models.Workspace) string {
	if workspace.DefaultAgentProfileID == nil {
		return ""
	}
	return *workspace.DefaultAgentProfileID
}
