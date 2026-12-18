package handlers

import (
	"context"
	"encoding/json"
	"slices"
	"strings"

	"github.com/kandev/kandev/internal/authz"
	"github.com/kandev/kandev/internal/automation"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	wf "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

type columnLinkService interface {
	GetAutomation(context.Context, string) (*automation.Automation, error)
	AddTrigger(context.Context, *automation.AddTriggerRequest) (*automation.AutomationTrigger, error)
}

type columnLinkRequest struct {
	Workspace  string `json:"workspace_id"`
	Automation string `json:"automation_id"`
	Workflow   string `json:"workflow_id"`
	Step       string `json:"step_id"`
	Label      string `json:"label"`
	Revision   uint64 `json:"revision"`
}

func (h *Handlers) columnLinkAccess(ctx context.Context, msg *ws.Message) (columnLinkService, mcpscope.Principal, columnLinkRequest) {
	p, ok := mcpscope.PrincipalFromContext(ctx)
	svc, available := h.automationCreator.(columnLinkService)
	var req columnLinkRequest
	if !ok || !holdsInteractiveSurface(p.Surface) || !available || h.taskSvc == nil || h.workflowSvc == nil || msg.ParsePayload(&req) != nil || req.Workspace == "" || req.Workspace != p.WorkspaceID || h.taskSvc.AuthorizeWorkspaceScope(ctx, p.WorkspaceID, authz.ScopeWorkspaceManage) != nil {
		return nil, p, req
	}
	return svc, p, req
}

func (r columnLinkRequest) valid() bool {
	return r.Step != "" && r.Workflow != "" && r.Automation != "" && len([]rune(r.Label)) <= 80
}

func (h *Handlers) handleColumnLink(ctx context.Context, msg *ws.Message) (*ws.Message, error) {
	svc, p, req := h.columnLinkAccess(ctx, msg)
	if svc == nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeForbidden, "Column configuration is unavailable", nil)
	}
	req.Label = strings.TrimSpace(req.Label)
	if !req.valid() {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "Specify a saved automation, workflow, step and a label of at most 80 characters", nil)
	}
	a, err := svc.GetAutomation(ctx, req.Automation)
	if err != nil || a == nil || a.WorkspaceID != p.WorkspaceID || a.ID != req.Automation {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeForbidden, "Automation unavailable", nil)
	}
	if reasons := a.ColumnLinkBlockers(); len(reasons) > 0 {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "Cannot link automation: "+strings.Join(reasons, ", "), nil)
	}
	objects := h.columnLinkPreview(ctx, a, req)
	if objects == nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "Select the saved destination workflow and step of this automation", nil)
	}
	confirmed, _ := ctx.Value(holdConfirmedKey{}).(*wf.AssistantHold)
	if confirmed == nil {
		req.Revision = a.ResourceRevision
		stored := *msg
		stored.Payload, err = json.Marshal(req)
		if err != nil {
			return nil, err
		}
		return h.storeAssistantHold(ctx, &stored, p, irreversibleActions[msg.Action], objects)
	}
	if confirmed.Action != msg.Action || req.Revision != a.ResourceRevision || !slices.Equal(confirmed.Affected, objects) {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeConflict, "Column settings changed. Review the latest settings", nil)
	}
	return req.apply(ctx, svc, msg)
}

func (h *Handlers) columnLinkPreview(ctx context.Context, a *automation.Automation, r columnLinkRequest) []wf.HoldObject {
	if a.WorkflowID != r.Workflow || a.WorkflowStepID != r.Step {
		return nil
	}
	w, err := h.workflowSvc.GetWorkflow(ctx, r.Workflow)
	if err != nil || w == nil || w.WorkspaceID != r.Workspace {
		return nil
	}
	step, err := h.workflowSvc.GetStep(ctx, r.Step)
	if err != nil || step == nil || step.WorkflowID != w.ID {
		return nil
	}
	label := r.Label
	if label == "" {
		label = a.Name
	}
	return []wf.HoldObject{{Kind: "column_automation", ID: a.ID, Name: a.Name}, {Kind: "workflow", ID: w.ID, Name: w.Name}, {Kind: "workflow_step", ID: step.ID, Name: step.Name}, {Kind: "column_label", ID: "manual", Name: label}}
}

func (r columnLinkRequest) apply(ctx context.Context, svc columnLinkService, msg *ws.Message) (*ws.Message, error) {
	config, err := json.Marshal(map[string]string{"workflow_id": r.Workflow, "step_id": r.Step, "label": r.Label, "mode": "manual"})
	if err != nil {
		return nil, err
	}
	tr, err := svc.AddTrigger(ctx, &automation.AddTriggerRequest{AutomationID: r.Automation, ExpectedRevision: &r.Revision, Type: automation.TriggerTypeWorkflowStep, Enabled: true, Config: config})
	if err != nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeConflict, "Cannot link the automation. Recheck permissions and settings", nil)
	}
	return ws.NewResponse(msg.ID, msg.Action, map[string]string{"trigger_id": tr.ID, "automation_id": r.Automation, "step_id": r.Step, "mode": "manual"})
}
