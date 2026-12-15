package service

import (
	"context"
	"errors"
	"testing"

	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	wfmodels "github.com/kandev/kandev/internal/workflow/models"
	v1 "github.com/kandev/kandev/pkg/api/v1"
)

func TestAssistantTaskFieldUndo(t *testing.T) {
	f := newWorkflowChangeFixture(t)
	j := &recordingChangeJournal{}
	f.svc.SetWorkflowChangeJournal(j)
	ctx := context.Background()
	title, priority, state := "New title", "medium", v1.TaskStateBlocked
	req := &UpdateTaskRequest{Title: &title, Priority: &priority, State: &state, AssistantEdit: true}
	for range 2 {
		if _, err := f.svc.UpdateTask(ctx, f.task.ID, req); err != nil {
			t.Fatal(err)
		}
	}
	change := j.only(t)
	if change.Kind != wfmodels.ChangeKindTaskUpdate {
		t.Fatal(change.Kind)
	}
	priority = "high"
	if _, err := f.svc.UpdateTask(ctx, f.task.ID, &UpdateTaskRequest{Priority: &priority}); err != nil {
		t.Fatal(err)
	}
	if err := f.svc.UndoTaskUpdate(ctx, change); err != nil {
		t.Fatal(err)
	}
	got, err := f.repo.GetTask(ctx, f.task.ID)
	if err != nil || got.Title != "Preserved title" || got.Priority != "high" || got.State != v1.TaskStateTODO {
		t.Fatalf("restored %+v, %v", got, err)
	}
	if err := f.svc.UndoTaskUpdate(ctx, change); !errors.Is(err, wfmodels.ErrChangeResourceChanged) {
		t.Fatal(err)
	}
	j.only(t)
}

func TestAssistantTaskStageUndo(t *testing.T) {
	f := newWorkflowChangeFixture(t)
	j := &recordingChangeJournal{}
	f.svc.SetWorkflowChangeJournal(j)
	moveToTarget(t, f)
	workflow := j.only(t)
	j.changes = nil
	ctx := mcpscope.WithPrincipal(context.Background(), mcpscope.Principal{WorkspaceID: f.task.WorkspaceID, CallerSessionID: "session-workflow-change", CallerTaskID: f.task.ID})
	_, err := f.svc.MoveTaskWithOptions(ctx, f.task.ID, "workflow-target", "target-implement", 0, MoveTaskOptions{StepHistoryActor: wfmodels.StepTransitionActorAgent, AllowActivePrimarySession: true})
	if err != nil {
		t.Fatal(err)
	}
	change := j.only(t)
	if change.Kind != wfmodels.ChangeKindTaskStage {
		t.Fatal(change.Kind)
	}
	if err := f.svc.UndoWorkflowChange(context.Background(), workflow); !errors.Is(err, wfmodels.ErrChangeResourceChanged) {
		t.Fatal(err)
	}
	if err := f.svc.UndoTaskStage(context.Background(), change); err != nil {
		t.Fatal(err)
	}
	got, err := f.repo.GetTask(ctx, f.task.ID)
	if err != nil || got.WorkflowStepID != "target-analysis" {
		t.Fatalf("restored %+v, %v", got, err)
	}
	if _, err := f.svc.MoveTaskWithOptions(context.Background(), f.task.ID, "workflow-target", "target-implement", 0, MoveTaskOptions{AllowActivePrimarySession: true}); err != nil {
		t.Fatal(err)
	}
	if err := f.svc.UndoTaskStage(context.Background(), change); !errors.Is(err, wfmodels.ErrChangeResourceChanged) {
		t.Fatal(err)
	}
	j.only(t)
}

func TestAssistantTaskStageDeferredWorkflow(t *testing.T) {
	f := newWorkflowChangeFixture(t)
	before := *f.task
	moveToTarget(t, f)
	j := &recordingChangeJournal{}
	f.svc.SetWorkflowChangeJournal(j)
	ctx := t.Context()
	target, err := f.svc.GetWorkflowStep(ctx, "target-analysis")
	if err != nil || target == nil {
		t.Fatalf("target: %v", err)
	}
	id, err := f.repo.GetLatestTaskStepTransitionID(ctx, f.task.ID)
	if err != nil || id <= 0 {
		t.Fatalf("transition: %d %v", id, err)
	}
	f.svc.RecordDeferredMove(ctx, &before, target, "missing", id)
	foreign := before
	foreign.WorkspaceID = "other"
	f.svc.RecordDeferredMove(ctx, &foreign, target, "session-workflow-change", id)
	f.svc.RecordDeferredMove(ctx, &before, target, "session-workflow-change", id)
	change := j.only(t)
	if change.Kind != wfmodels.ChangeKindTaskWorkflow || change.SessionID != "session-workflow-change" {
		t.Fatalf("unexpected receipt: %+v", change)
	}
}
