package automation

import (
	"context"
	"encoding/json"
	"errors"
	"testing"
)

func TestColumnAutomationBinding(t *testing.T) {
	s := newTestService(t)
	a := &Automation{TaskMode: TaskModeNormalTask, WorkspaceID: "w", WorkflowID: "wf", WorkflowStepID: "step", Name: "cut", Enabled: true, MaxConcurrentRuns: 1}
	ctx := context.Background()
	if err := s.store.CreateAutomation(ctx, a); err != nil {
		t.Fatal(err)
	}
	req := &AddTriggerRequest{AutomationID: a.ID, Type: "workflow_step", Enabled: true, Config: json.RawMessage(`{"workflow_id":"wf","step_id":"other","mode":"manual"}`)}
	if _, err := s.AddTrigger(ctx, req); err == nil {
		t.Fatal("accepted wrong destination")
	}
	req.Config = json.RawMessage(`{"workflow_id":"wf","step_id":"step","mode":"manual"}`)
	stale := uint64(100)
	req.ExpectedRevision = &stale
	if _, err := s.AddTrigger(ctx, req); !errors.Is(err, ErrAutomationSettingsConflict) {
		t.Fatalf("stale binding: %v", err)
	}
	req.ExpectedRevision = nil
	if _, err := s.AddTrigger(ctx, req); err != nil {
		t.Fatal(err)
	}
	if _, err := s.AddTrigger(ctx, req); err == nil {
		t.Fatal("duplicate binding")
	}
}

func TestColumnAutomationAdmission(t *testing.T) {
	ctx := context.Background()
	s := newTestService(t)
	a := &Automation{TaskMode: TaskModeNormalTask, WorkspaceID: "w", WorkflowID: "wf", WorkflowStepID: "step", Name: "cut", Enabled: true, MaxConcurrentRuns: 1}
	if err := s.store.CreateAutomation(ctx, a); err != nil {
		t.Fatal(err)
	}
	_, err := s.store.db.Exec("CREATE TABLE tasks(id TEXT,workspace_id TEXT,archived_at TEXT,state TEXT);CREATE TABLE task_sessions(task_id TEXT,is_primary INTEGER,state TEXT,id TEXT);CREATE TABLE task_session_turns(task_session_id TEXT,completed_at TEXT)")
	if err != nil {
		t.Fatal(err)
	}
	tr, err := s.AddTrigger(ctx, &AddTriggerRequest{AutomationID: a.ID, Type: TriggerTypeWorkflowStep, Enabled: true, Config: json.RawMessage(`{"workflow_id":"wf","step_id":"step","mode":"manual"}`)})
	if err != nil {
		t.Fatal(err)
	}
	a, err = s.GetAutomation(ctx, a.ID)
	if err != nil {
		t.Fatal(err)
	}
	claim := columnClaim{Trigger: tr.ID, Version: tr.TriggerRevision}
	s.store.db.SetMaxOpenConns(1)
	results := make(chan FireResult, 2)
	for range 2 {
		go func() {
			res, fireErr := s.fireColumn(ctx, a, claim)
			if fireErr != nil && !errors.Is(fireErr, ErrAutomationSettingsConflict) {
				t.Errorf("fire: %v", fireErr)
			}
			results <- res
		}()
	}
	var result FireResult
	for range 2 {
		res := <-results
		if res.RunID != "" {
			if result.RunID != "" {
				t.Error("two clients launched separate runs")
			}
			result = res
		}
	}
	if result.RunID == "" {
		t.Fatal("neither client launched a run")
	}
	items, err := s.ListAutomations(ctx, "w")
	if err != nil {
		t.Fatal(err)
	}
	rows, err := s.columnActions(ctx, items)
	if err != nil || len(rows) != 1 || rows[0].Busy != 1 || rows[0].Run != result.RunID {
		t.Fatalf("pending launch %+v %v", rows, err)
	}
	_, err = s.store.db.Exec("UPDATE automation_runs SET status='succeeded',task_id='output',dedup_key='' WHERE id=?; ", result.RunID)
	if err != nil {
		t.Fatal(err)
	}
	_, err = s.store.db.Exec("INSERT INTO tasks VALUES('output','w',NULL,'REVIEW'); INSERT INTO task_sessions VALUES('output',1,'WAITING_FOR_INPUT','session')")
	if err != nil {
		t.Fatal(err)
	}
	rows, err = s.columnActions(ctx, items)
	if err != nil || len(rows) != 1 || rows[0].Busy != 0 {
		t.Fatalf("projection %+v %v", rows, err)
	}
	next := columnClaim{Trigger: tr.ID, Version: rows[0].Version}
	for _, step := range []struct {
		query string
		busy  int
	}{
		{"UPDATE task_sessions SET state='RUNNING'", 1},
		{"UPDATE task_sessions SET state='WAITING_FOR_INPUT';INSERT INTO task_session_turns VALUES('session',NULL)", 1},
		{"UPDATE task_session_turns SET completed_at='done';UPDATE automation_runs SET status='task_created' WHERE task_id='output'", 1},
		{"UPDATE automation_runs SET status='failed' WHERE task_id='output'", 0},
	} {
		if _, err = s.store.db.Exec(step.query); err != nil {
			t.Fatal(err)
		}
		rows, err = s.columnActions(ctx, items)
		if err != nil || len(rows) != 1 || rows[0].Busy != step.busy {
			t.Fatalf("%s: %+v %v", step.query, rows, err)
		}
		if step.busy == 1 {
			if rows[0].Run != result.RunID || rows[0].Task != "output" {
				t.Fatalf("lost active output %+v", rows)
			}
		}
	}
	if _, err = s.fireColumn(ctx, a, claim); err == nil {
		t.Fatal("stale submission admitted")
	}
	if _, err = s.store.db.Exec("UPDATE automation_runs SET status='task_created' WHERE task_id='output'; UPDATE task_sessions SET state='RUNNING'"); err != nil {
		t.Fatal(err)
	}
	if res, e := s.FireTrigger(ctx, a.ID, "", TriggerTypeManual, nil, DedupKey("")); e != nil || !res.Skipped {
		t.Fatalf("ordinary manual run should be capped: %+v %v", res, e)
	}
	if result, err = s.fireColumn(ctx, items[0], next); err != nil || result.RunID == "" || result.Skipped {
		t.Fatalf("next %+v %v", result, err)
	}
}

func TestColumnAutomationEntry(t *testing.T) {
	ctx := context.Background()
	s := newTestService(t)
	a := &Automation{TaskMode: TaskModeNormalTask, WorkspaceID: "w", WorkflowID: "wf", WorkflowStepID: "step", Name: "checks", Enabled: true, MaxConcurrentRuns: 1}
	if err := s.store.CreateAutomation(ctx, a); err != nil {
		t.Fatal(err)
	}
	_, err := s.store.db.Exec("CREATE TABLE task_step_transitions(id INTEGER PRIMARY KEY,task_id TEXT,to_workflow_step_id TEXT,occurred_at TIMESTAMP);CREATE TABLE tasks(id TEXT,workspace_id TEXT,workflow_step_id TEXT,archived_at TEXT);INSERT INTO tasks VALUES('src','w','step',NULL)")
	if err != nil {
		t.Fatal(err)
	}
	tr, err := s.AddTrigger(ctx, &AddTriggerRequest{AutomationID: a.ID, Type: TriggerTypeWorkflowStep, Enabled: true, Config: json.RawMessage(`{"workflow_id":"wf","step_id":"step","mode":"on_entry"}`)})
	if err != nil {
		t.Fatal(err)
	}
	a, err = s.GetAutomation(ctx, a.ID)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = s.store.db.Exec("INSERT INTO task_step_transitions VALUES(1,'src','step',?)", tr.UpdatedAt); err != nil {
		t.Fatal(err)
	}
	c := columnClaim{Trigger: tr.ID, Version: tr.TriggerRevision, Source: "src", Entry: 1}
	result, err := s.fireColumn(ctx, a, c)
	if err != nil || result.RunID == "" {
		t.Fatalf("entry %+v %v", result, err)
	}
	if _, err = s.store.db.Exec("UPDATE automation_runs SET status='succeeded',dedup_key=''"); err != nil {
		t.Fatal(err)
	}
	if result, err = s.fireColumn(ctx, a, c); err == nil && !result.Skipped {
		t.Fatal("replayed entry")
	}
	if _, err = s.store.db.Exec("INSERT INTO task_step_transitions VALUES(2,'src','step',?)", tr.UpdatedAt); err != nil {
		t.Fatal(err)
	}
	c.Entry = 2
	if result, err = s.fireColumn(ctx, a, c); err != nil || result.RunID == "" {
		t.Fatalf("re-entry %+v %v", result, err)
	}
	if _, err = s.store.db.Exec("INSERT INTO task_step_transitions VALUES(3,'src','step',?)", tr.UpdatedAt); err != nil {
		t.Fatal(err)
	}
	c.Entry = 3
	if result, err = s.fireColumn(ctx, a, c); err != nil || !result.Skipped {
		t.Fatalf("automatic entry should be capped: %+v %v", result, err)
	}
}
