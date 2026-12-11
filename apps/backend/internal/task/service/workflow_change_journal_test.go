package service

import (
	"context"
	"encoding/json"
	"errors"
	"testing"

	wfmodels "github.com/kandev/kandev/internal/workflow/models"
)

type recordingChangeJournal struct {
	changes []wfmodels.ResourceChange
}

func (j *recordingChangeJournal) RecordResourceChange(ctx context.Context, rc wfmodels.ResourceChange) *wfmodels.WorkspaceChange {
	if wfmodels.JournalDisabled(ctx) {
		return nil
	}
	j.changes = append(j.changes, rc)
	return asChange(rc)
}

func asChange(rc wfmodels.ResourceChange) *wfmodels.WorkspaceChange {
	before, _ := json.Marshal(rc.Before)
	after, _ := json.Marshal(rc.After)
	return &wfmodels.WorkspaceChange{
		WorkspaceID: rc.WorkspaceID, Kind: rc.Kind, ContainerID: rc.ContainerID,
		ResourceID: rc.ResourceID, SessionID: rc.SessionID, Before: before, After: after,
	}
}

func (j *recordingChangeJournal) only(t *testing.T) *wfmodels.WorkspaceChange {
	t.Helper()
	if len(j.changes) != 1 {
		t.Fatalf("journaled %d changes, want 1", len(j.changes))
	}
	return asChange(j.changes[0])
}

func moveToTarget(t *testing.T, fixture workflowChangeFixture) {
	t.Helper()
	fixture.svc.SetWorkflowMovePreflight(&workflowChangePreflightRecorder{})
	if _, err := fixture.svc.MoveTaskWithOptions(
		context.Background(), fixture.task.ID, "workflow-target", "target-analysis", 0,
		MoveTaskOptions{AllowActivePrimarySession: true, WorkflowChange: fixture.request},
	); err != nil {
		t.Fatalf("MoveTaskWithOptions: %v", err)
	}
}

func TestWorkflowChangeIsJournaledAndUndoRestoresWorkflowAndAgents(t *testing.T) {
	fixture := newWorkflowChangeFixture(t)
	journal := &recordingChangeJournal{}
	fixture.svc.SetWorkflowChangeJournal(journal)
	fixture.request.OriginSessionID = "session-workflow-change"

	moveToTarget(t, fixture)
	change := journal.only(t)
	if change.Kind != wfmodels.ChangeKindTaskWorkflow || change.ResourceID != fixture.task.ID ||
		change.ContainerID != "workflow-target" || change.SessionID != "session-workflow-change" {
		t.Fatalf("journaled change = %+v", change)
	}
	var before, after taskWorkflowSnapshot
	_ = json.Unmarshal(change.Before, &before)
	_ = json.Unmarshal(change.After, &after)
	if before.WorkflowName != "Source" || after.WorkflowName != "Target" || after.TaskTitle != "Preserved title" {
		t.Fatalf("snapshots = %+v -> %+v", before, after)
	}
	if before.AgentOverrides["old-source-profile"] != "old-replacement-profile" {
		t.Fatalf("before agent choices = %v", before.AgentOverrides)
	}

	if err := fixture.svc.UndoWorkflowChange(wfmodels.WithoutJournal(context.Background()), change); err != nil {
		t.Fatalf("UndoWorkflowChange: %v", err)
	}
	restored, err := fixture.repo.GetTask(context.Background(), fixture.task.ID)
	if err != nil {
		t.Fatalf("GetTask: %v", err)
	}
	if restored.WorkflowID != "workflow-source" || restored.WorkflowStepID != "source-step" {
		t.Fatalf("restored task in %s/%s", restored.WorkflowID, restored.WorkflowStepID)
	}
	if replacement, ok := restored.WorkflowAgentOverrides.ReplacementFor("workflow-source", "source-step"); !ok || replacement != "old-replacement-profile" {
		t.Fatalf("restored override = %q, %v", replacement, ok)
	}
	if len(journal.changes) != 1 {
		t.Fatalf("undo journaled a new change: %d", len(journal.changes))
	}
}

func TestWorkflowChangeUndoConflictsAfterTheTaskLeftTheWorkflow(t *testing.T) {
	fixture := newWorkflowChangeFixture(t)
	journal := &recordingChangeJournal{}
	fixture.svc.SetWorkflowChangeJournal(journal)
	moveToTarget(t, fixture)
	change := journal.only(t)

	var after taskWorkflowSnapshot
	_ = json.Unmarshal(change.After, &after)
	after.WorkflowID = "workflow-elsewhere"
	change.After, _ = json.Marshal(after)
	err := fixture.svc.UndoWorkflowChange(wfmodels.WithoutJournal(context.Background()), change)
	if !errors.Is(err, wfmodels.ErrChangeResourceChanged) {
		t.Fatalf("undo error = %v, want ErrChangeResourceChanged", err)
	}
}

func TestWorkflowChangeIgnoresOriginSessionOutsideTheWorkspace(t *testing.T) {
	fixture := newWorkflowChangeFixture(t)
	journal := &recordingChangeJournal{}
	fixture.svc.SetWorkflowChangeJournal(journal)
	fixture.request.OriginSessionID = "session-that-does-not-exist"
	moveToTarget(t, fixture)
	if change := journal.only(t); change.SessionID != "" {
		t.Fatalf("session id = %q, want empty", change.SessionID)
	}
}
