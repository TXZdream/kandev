package automation

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/jmoiron/sqlx"
	"github.com/kandev/kandev/internal/authz"
)

type ColumnAccess interface {
	AuthorizeWorkspaceScope(context.Context, string, authz.Scope) error
	AuthorizeTaskAccess(context.Context, string) error
}

func (s *Service) SetColumnAccess(access ColumnAccess) { s.columnAccess = access }
func (s *Service) authorizeColumnEdit(ctx context.Context, a *Automation) error {
	if s.columnAccess != nil {
		return s.columnAccess.AuthorizeWorkspaceScope(ctx, a.WorkspaceID, authz.ScopeWorkspaceManage)
	}
	return nil
}

const TriggerTypeWorkflowStep TriggerType = "workflow_step"

type columnConfig struct {
	Workflow string `json:"workflow_id"`
	Step     string `json:"step_id"`
	Label    string `json:"label"`
	Mode     string `json:"mode"`
}

func (s *Service) columnConfig(ctx context.Context, a *Automation, raw json.RawMessage) (columnConfig, error) {
	var c columnConfig
	if json.Unmarshal(raw, &c) != nil || c.Step == "" || c.Workflow == "" || c.Step != a.WorkflowStepID || c.Workflow != a.WorkflowID ||
		(c.Mode != "manual" && c.Mode != "on_entry") || len([]rune(c.Label)) > 80 || a.TaskMode != TaskModeNormalTask ||
		a.ManagedOwnerInstallationID != "" || (a.ContinuationPolicy != "" && a.ContinuationPolicy != ContinuationPolicyNewTask) ||
		(a.RetryPolicy.Mode != "" && a.RetryPolicy.Mode != RetryModeDisabled) {
		return c, fmt.Errorf("invalid column action or incompatible destination")
	}
	return c, s.authorizeWorkflowStepOwnership(ctx, a.WorkspaceID, c.Workflow, c.Step)
}

func columnTrigger(a *Automation) *AutomationTrigger {
	for i := range a.Triggers {
		if a.Triggers[i].Type == TriggerTypeWorkflowStep {
			return &a.Triggers[i]
		}
	}
	return nil
}

func validateColumnEdit(a *Automation, r *UpdateAutomationRequest) error {
	if columnTrigger(a) == nil {
		return nil
	}
	if r.WorkflowID != nil && *r.WorkflowID != a.WorkflowID || r.WorkflowStepID != nil && *r.WorkflowStepID != a.WorkflowStepID ||
		r.TaskMode != nil && *r.TaskMode != a.TaskMode || r.ContinuationPolicy != nil && *r.ContinuationPolicy != ContinuationPolicyNewTask ||
		r.RetryPolicy != nil && r.RetryPolicy.Mode != RetryModeDisabled {
		return fmt.Errorf("unlink the column action before changing its destination or execution policy")
	}
	return nil
}

type columnAction struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Label   string `json:"label"`
	Trigger string `json:"trigger"`
	Step    string `json:"step"`
	Mode    string `json:"mode"`
	Enabled bool   `json:"enabled"`
	Version int64  `json:"version"`
	Run     string `json:"run,omitempty" db:"run_id"`
	Task    string `json:"task,omitempty" db:"task_id"`
	Status  string `json:"status,omitempty" db:"status"`
	Busy    int    `json:"busy" db:"busy"`
}

const columnRunSQL = `SELECT ar.id AS run_id,COALESCE(t.id,'') AS task_id,
CASE WHEN t.archived_at IS NOT NULL THEN 'archived'
 WHEN t.state IN ('COMPLETED','FAILED','CANCELLED') THEN t.state
 WHEN ts.state='WAITING_FOR_INPUT' THEN ts.state
 ELSE COALESCE(t.state,ar.status) END AS status,
CASE WHEN ar.retry_state='scheduled' OR ar.status IN ('triggered','scheduled_retry') THEN 1
 WHEN t.id IS NULL OR t.archived_at IS NOT NULL OR ts.state='CANCELLED' THEN 0
 WHEN ts.state IN ('STARTING','RUNNING') OR EXISTS (
   SELECT 1 FROM task_session_turns turn WHERE turn.task_session_id=ts.id AND turn.completed_at IS NULL
 ) THEN 1
 WHEN ar.status='task_created' AND t.state NOT IN ('COMPLETED','FAILED','CANCELLED')
 AND COALESCE(ts.state,'') NOT IN ('COMPLETED','FAILED','CANCELLED') THEN 1
 ELSE 0 END AS busy
FROM automation_runs ar JOIN automations a ON a.id=ar.automation_id
LEFT JOIN tasks t ON t.id=ar.task_id AND t.workspace_id=a.workspace_id
LEFT JOIN task_sessions ts ON ts.task_id=t.id AND ts.is_primary=1
WHERE ar.automation_id=? AND ar.protected_creator_user_id=''
ORDER BY busy DESC, ar.created_at DESC, ar.id DESC LIMIT 1`

func (s *Service) columnActions(ctx context.Context, items []*Automation) ([]columnAction, error) {
	out := []columnAction{}
	for _, a := range items {
		tr := columnTrigger(a)
		if tr == nil {
			continue
		}
		c, err := s.columnConfig(ctx, a, tr.Config)
		if err != nil {
			continue
		}
		label := strings.TrimSpace(c.Label)
		if label == "" {
			label = a.Name
		}
		v := columnAction{ID: a.ID, Name: a.Name, Label: label, Trigger: tr.ID, Step: c.Step, Mode: c.Mode, Enabled: a.Enabled && tr.Enabled, Version: tr.TriggerRevision}
		err = s.store.ro.GetContext(ctx, &v, s.store.ro.Rebind(columnRunSQL), a.ID)
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			return nil, err
		}
		if s.columnAccess != nil {
			if v.Task != "" && s.columnAccess.AuthorizeTaskAccess(ctx, v.Task) != nil {
				v.Task = ""
				v.Run = ""
				v.Status = ""
			}
			if s.columnAccess.AuthorizeWorkspaceScope(ctx, a.WorkspaceID, authz.ScopeTaskWrite) != nil {
				v.Enabled = false
			}
		}
		out = append(out, v)
	}
	return out, nil
}

type columnClaim struct {
	Trigger string `json:"trigger"`
	Version int64  `json:"version"`
	Entry   int64  `json:"-"`
	Source  string `json:"-"`
}
type columnClaimKey struct{}

func isManualColumnLaunch(ctx context.Context, triggerID string, triggerType TriggerType, policy ContinuationPolicy) bool {
	claim, ok := ctx.Value(columnClaimKey{}).(columnClaim)
	return ok && claim.Entry == 0 && claim.Trigger == triggerID && triggerType == TriggerTypeWorkflowStep &&
		(policy == "" || policy == ContinuationPolicyNewTask)
}

func (s *Service) fireColumn(ctx context.Context, a *Automation, claim columnClaim) (FireResult, error) {
	if s.columnAccess != nil {
		if err := s.columnAccess.AuthorizeWorkspaceScope(ctx, a.WorkspaceID, authz.ScopeTaskWrite); err != nil {
			return FireResult{}, err
		}
	}
	tr := columnTrigger(a)
	if tr == nil || tr.ID != claim.Trigger || tr.TriggerRevision != claim.Version || !tr.Enabled || !a.Enabled {
		return FireResult{}, ErrAutomationSettingsConflict
	}
	c, err := s.columnConfig(ctx, a, tr.Config)
	if err != nil {
		return FireResult{}, err
	}
	if (claim.Entry == 0) != (c.Mode == "manual") {
		return FireResult{}, ErrAutomationSettingsConflict
	}
	data, _ := json.Marshal(map[string]any{"source": "workflow_step", "step_id": c.Step, "source_task_id": claim.Source, "transition_id": claim.Entry})
	key := fmt.Sprintf("column:%s:%d:%d", tr.ID, claim.Version, claim.Entry)
	return s.FireTrigger(context.WithValue(ctx, columnClaimKey{}, claim), a.ID, tr.ID, tr.Type, data, DedupKey(key))
}

// Claim the displayed version and insert the run in the same transaction.
// A completed run may clear its dedup key while an old dialog remains open.
func claimColumn(ctx context.Context, tx *sqlx.Tx, r *AutomationRun) error {
	claim, ok := ctx.Value(columnClaimKey{}).(columnClaim)
	// A skipped manual attempt does not consume the binding revision.
	if ok && claim.Entry == 0 && r.Status == RunStatusSkipped {
		r.DedupKey = ""
	}
	if !ok || r.Status != RunStatusTriggered {
		return nil
	}
	if claim.Entry != 0 {
		return checkEntry(ctx, tx, r, claim)
	}
	result, err := tx.ExecContext(ctx, tx.Rebind(`UPDATE automation_triggers SET trigger_revision=trigger_revision+1
 WHERE id=? AND automation_id=? AND trigger_revision=? AND enabled=TRUE AND type='workflow_step'
 AND EXISTS (SELECT 1 FROM automations WHERE id=? AND enabled=TRUE)`), claim.Trigger, r.AutomationID, claim.Version, r.AutomationID)
	if err != nil {
		return err
	}
	n, err := result.RowsAffected()
	if err != nil || n != 1 {
		return ErrAutomationSettingsConflict
	}
	return nil
}
func checkEntry(ctx context.Context, tx *sqlx.Tx, r *AutomationRun, c columnClaim) error {
	var valid int
	err := tx.GetContext(ctx, &valid, tx.Rebind(`SELECT COUNT(*) FROM automation_triggers tr
 JOIN automations a ON a.id=tr.automation_id
 JOIN tasks t ON t.workspace_id=a.workspace_id AND t.workflow_step_id=a.workflow_step_id
 JOIN task_step_transitions e ON e.task_id=t.id AND e.to_workflow_step_id=t.workflow_step_id
 WHERE tr.id=? AND tr.automation_id=? AND tr.trigger_revision=? AND tr.enabled=TRUE AND a.enabled=TRUE
 AND e.id=? AND e.occurred_at>=tr.updated_at AND t.id=? AND t.archived_at IS NULL
 AND NOT EXISTS(SELECT 1 FROM task_step_transitions n WHERE n.task_id=t.id AND n.id>e.id)
 AND NOT EXISTS(SELECT 1 FROM automation_runs ar WHERE ar.automation_id=a.id
 AND (ar.task_id=t.id OR (ar.trigger_id=tr.id AND ar.trigger_data=?)))`),
		c.Trigger, r.AutomationID, c.Version, c.Entry, c.Source, string(r.TriggerData))
	if err != nil {
		return err
	}
	if valid != 1 {
		return ErrAutomationSettingsConflict
	}
	return nil
}

// OnColumnEntry consumes only committed manual moves. The transaction checks
// that the same entry still owns the task before recording its run.
func (s *Service) OnColumnEntry(ctx context.Context, workspace, step, source string, entry int64) error {
	if entry <= 0 || source == "" {
		return nil
	}
	var ids []string
	err := s.store.ro.SelectContext(ctx, &ids, s.store.ro.Rebind(`SELECT a.id FROM automations a
 JOIN automation_triggers tr ON tr.automation_id=a.id
 WHERE a.workspace_id=? AND a.workflow_step_id=? AND tr.type='workflow_step'
 AND tr.enabled=TRUE AND a.enabled=TRUE`), workspace, step)
	if err != nil {
		return err
	}
	var result error
	for _, id := range ids {
		a, err := s.GetAutomation(ctx, id)
		if err != nil {
			return err
		}
		if a == nil || a.WorkspaceID != workspace || a.WorkflowStepID != step {
			continue
		}
		tr := columnTrigger(a)
		if tr == nil {
			continue
		}
		c, err := s.columnConfig(ctx, a, tr.Config)
		if err != nil || c.Mode != "on_entry" {
			continue
		}
		_, err = s.fireColumn(ctx, a, columnClaim{Trigger: tr.ID, Version: tr.TriggerRevision, Entry: entry, Source: source})
		result = errors.Join(result, err)
	}
	return result
}

// ColumnLinkBlockers exposes only safe reason codes to workspace editors.
func (a *Automation) ColumnLinkBlockers() []string {
	reasons := []string{}
	if a.TaskMode != TaskModeNormalTask {
		reasons = append(reasons, "taskMode")
	}
	if a.ManagedOwnerInstallationID != "" || a.ManagedDestination != nil {
		reasons = append(reasons, "managed")
	}
	if a.ContinuationPolicy != "" && a.ContinuationPolicy != ContinuationPolicyNewTask {
		reasons = append(reasons, "continuation")
	}
	if a.RetryPolicy.Mode != "" && a.RetryPolicy.Mode != RetryModeDisabled {
		reasons = append(reasons, "retry")
	}
	if len(a.CredentialChoices) > 0 {
		reasons = append(reasons, "credentials")
	}
	if columnTrigger(a) != nil {
		reasons = append(reasons, "linked")
	}
	return reasons
}
