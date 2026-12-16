package handlers

import (
	"context"
	"encoding/json"
	"net/http"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/kandev/kandev/internal/events"
	"github.com/kandev/kandev/internal/events/bus"
	taskmodels "github.com/kandev/kandev/internal/task/models"
	taskservice "github.com/kandev/kandev/internal/task/service"
	"github.com/kandev/kandev/internal/workflow/models"
)

const changesPath = "/api/v1/workspaces/ws-1/changes"

func setupChangeRouter(t *testing.T) (*workflowHarness, *[]string) {
	t.Helper()
	h := setupStepRouter(t)
	h.setWorkflowProvider(&fakeWorkflowProvider{workflows: []*taskmodels.Workflow{
		{ID: "workflow-1", WorkspaceID: "ws-1", Name: "Main"},
	}})
	h.service.SetChangeEventBus(h.eventBus)
	var subjects []string
	for _, subject := range []string{events.WorkspaceChangeApplied, events.WorkspaceChangeUndone} {
		if _, err := h.eventBus.Subscribe(subject, func(_ context.Context, ev *bus.Event) error {
			data, _ := ev.Data.(map[string]interface{})
			if data["workspace_id"] != "ws-1" {
				t.Errorf("%s workspace_id = %v, want ws-1", ev.Subject, data["workspace_id"])
			}
			subjects = append(subjects, ev.Subject)
			return nil
		}); err != nil {
			t.Fatalf("subscribe %s: %v", subject, err)
		}
	}
	return h, &subjects
}

func listChanges(t *testing.T, h *workflowHarness) []models.WorkspaceChange {
	t.Helper()
	rec := doRaw(t, h, http.MethodGet, changesPath, "")
	if rec.Code != http.StatusOK {
		t.Fatalf("list status = %d, body = %s", rec.Code, rec.Body.String())
	}
	var body struct {
		Changes []models.WorkspaceChange `json:"changes"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode changes: %v", err)
	}
	return body.Changes
}

func renameStep(t *testing.T, h *workflowHarness, id, name string) {
	t.Helper()
	rec := doJSON(t, h.router, http.MethodPut, "/api/v1/workflow/steps/"+id, map[string]interface{}{"name": name})
	if rec.Code != http.StatusOK {
		t.Fatalf("rename status = %d, body = %s", rec.Code, rec.Body.String())
	}
}

// @covers AC-TASKS-COMMAND-CENTER-001.4, AC-TASKS-COMMAND-CENTER-001.5, AC-TASKS-COMMAND-CENTER-001.8
func TestHTTPChangeHistoryAndUndo(t *testing.T) {
	h, subjects := setupChangeRouter(t)
	step := createStepViaHTTP(t, h.router, map[string]interface{}{"workflow_id": "workflow-1", "name": "Backlog", "position": 0})
	renameStep(t, h, step.ID, "Inbox")
	renameStep(t, h, step.ID, "Triage")

	changes := listChanges(t, h)
	if len(changes) != 3 || changes[0].Kind != models.ChangeKindStepUpdate || changes[2].Kind != models.ChangeKindStepCreate {
		t.Fatalf("changes = %+v, want two updates over one create", changes)
	}
	newest, earlier := changes[0], changes[1]

	rec := doRaw(t, h, http.MethodPost, changesPath+"/"+earlier.ID+"/undo", "")
	if rec.Code != http.StatusConflict {
		t.Fatalf("blocked undo status = %d, body = %s", rec.Code, rec.Body.String())
	}
	var conflict struct {
		ErrorCode string                  `json:"error_code"`
		Blocking  *models.WorkspaceChange `json:"blocking_change"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &conflict); err != nil {
		t.Fatalf("decode conflict: %v", err)
	}
	if conflict.ErrorCode != "change_conflict" || conflict.Blocking == nil || conflict.Blocking.ID != newest.ID {
		t.Fatalf("conflict = %+v, want blocking change %s", conflict, newest.ID)
	}

	h.service.SetWorkflowMutationReadOnlyChecker(func(context.Context, string) (bool, bool, error) {
		return false, false, taskservice.ErrForbidden
	})
	denied := doRaw(t, h, http.MethodPost, changesPath+"/"+newest.ID+"/undo", "")
	require.Equal(t, http.StatusForbidden, denied.Code)
	require.Equal(t, models.ChangeStatusApplied, listChanges(t, h)[0].Status)
	require.Len(t, *subjects, 3)
	h.service.SetWorkflowMutationReadOnlyChecker(nil)

	rec = doRaw(t, h, http.MethodPost, changesPath+"/"+newest.ID+"/undo", "")
	if rec.Code != http.StatusOK {
		t.Fatalf("undo status = %d, body = %s", rec.Code, rec.Body.String())
	}
	restored, err := h.repo.GetStep(context.Background(), step.ID)
	if err != nil || restored.Name != "Inbox" {
		t.Fatalf("restored step = %+v, %v; want name Inbox", restored, err)
	}
	requireJSONError(t, doRaw(t, h, http.MethodPost, "/api/v1/workspaces/ws-2/changes/"+newest.ID+"/undo", ""),
		http.StatusNotFound, "Change not found")
	if got := *subjects; len(got) != 4 || got[3] != events.WorkspaceChangeUndone {
		t.Fatalf("change events = %v, want three applied then one undone", got)
	}
}

type stepWithChange struct {
	ID     string                  `json:"id"`
	Name   string                  `json:"name"`
	Prompt string                  `json:"prompt"`
	Change *models.WorkspaceChange `json:"change"`
}

func decodeStepWithChange(t *testing.T, body []byte) stepWithChange {
	t.Helper()
	var step stepWithChange
	if err := json.Unmarshal(body, &step); err != nil {
		t.Fatalf("decode step: %v", err)
	}
	return step
}

// @covers AC-TASKS-COMMAND-CENTER-004.2
func TestHTTPUpdateStepReturnsItsChange(t *testing.T) {
	h, _ := setupChangeRouter(t)
	step := createStepViaHTTP(t, h.router, map[string]interface{}{"workflow_id": "workflow-1", "name": "Review", "position": 0})
	rec := doJSON(t, h.router, http.MethodPut, "/api/v1/workflow/steps/"+step.ID,
		map[string]interface{}{"name": "QA review", "prompt": "Check the tests."})
	if rec.Code != http.StatusOK {
		t.Fatalf("update status = %d, body = %s", rec.Code, rec.Body.String())
	}
	body := decodeStepWithChange(t, rec.Body.Bytes())
	if body.Name != "QA review" || body.Prompt != "Check the tests." || body.Change == nil ||
		body.Change.Kind != models.ChangeKindStepUpdate || body.Change.ResourceID != step.ID {
		t.Fatalf("body = %+v, want the updated step with its update change", body)
	}
}

// @covers AC-TASKS-COMMAND-CENTER-004.2
func TestHTTPCreateStepReturnsItsChange(t *testing.T) {
	h, _ := setupChangeRouter(t)
	rec := doJSON(t, h.router, http.MethodPost, "/api/v1/workflow/steps",
		map[string]interface{}{"workflow_id": "workflow-1", "name": "QA review", "position": 0})
	if rec.Code != http.StatusCreated {
		t.Fatalf("create status = %d, body = %s", rec.Code, rec.Body.String())
	}
	body := decodeStepWithChange(t, rec.Body.Bytes())
	if body.Name != "QA review" || body.Change == nil || body.Change.Kind != models.ChangeKindStepCreate ||
		body.Change.ResourceID != body.ID || body.Change.WorkspaceID != "ws-1" {
		t.Fatalf("body = %+v, want the step with its create change", body)
	}
}

func TestHTTPUndoStartSelectionRefreshesBothSteps(t *testing.T) {
	for _, action := range []string{"create", "update"} {
		t.Run(action, func(t *testing.T) {
			h, _ := setupChangeRouter(t)
			old := createStepViaHTTP(t, h.router, map[string]any{"workflow_id": "workflow-1", "name": "Original", "position": 0, "is_start_step": true})
			next := createStepViaHTTP(t, h.router, map[string]any{"workflow_id": "workflow-1", "name": "New", "position": 1, "is_start_step": action == "create"})
			first := events.WorkflowStepDeleted
			if action == "update" {
				first = events.WorkflowStepUpdated
				r := doJSON(t, h.router, http.MethodPut, "/api/v1/workflow/steps/"+next.ID, map[string]any{"is_start_step": true})
				require.Equal(t, http.StatusOK, r.Code)
			}
			change := listChanges(t, h)[0]
			renameStep(t, h, old.ID, "Renamed")
			rec := recordStepEvents(t, h.eventBus)
			r := doRaw(t, h, http.MethodPost, changesPath+"/"+change.ID+"/undo", "")
			require.Equal(t, http.StatusOK, r.Code, r.Body.String())
			require.Equal(t, []string{first, events.WorkflowStepUpdated}, rec.subjects())
			require.Equal(t, next.ID, rec.events[0].step["id"])
			restored := rec.events[1].step
			require.Equal(t, old.ID, restored["id"])
			require.Equal(t, "Renamed", restored["name"])
			require.Equal(t, true, restored["is_start_step"])
		})
	}
}
