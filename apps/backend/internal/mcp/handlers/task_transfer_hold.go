package handlers

import (
	"context"
	"errors"
	"slices"
	"strings"

	"go.uber.org/zap"

	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/task/models"
	"github.com/kandev/kandev/internal/task/repository/repoerrors"
	wf "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

// A committed retry is a read. A new transfer requires a decision in
// the source conversation, including when the destination was named.
func (h *Handlers) holdTransfer(ctx context.Context, msg *ws.Message) (*ws.Message, error) {
	p, ok := mcpscope.PrincipalFromContext(ctx)
	if !ok || !holdsInteractiveSurface(p.Surface) {
		return nil, nil
	}
	c, rejection := h.parseTransferCommand(ctx, msg)
	if rejection != nil {
		return rejection, nil
	}
	if h.taskSvc == nil || h.workflowSvc == nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeUnavailable, "Task transfer unavailable", nil)
	}
	receipt, found, err := h.taskSvc.ReplayTaskTransfer(ctx, c)
	if err != nil {
		return transferPreviewError(msg, err)
	}
	if found {
		return ws.NewResponse(msg.ID, msg.Action, receipt)
	}
	if p.WorkspaceID != c.ExpectedSourceWorkspaceID || c.ExpectedSourceWorkspaceID == c.DestinationWorkspaceID {
		return h.refuseTransferPreview(ctx, msg, c, repoerrors.ErrTaskNotFound)
	}
	affected, err := h.transferPreview(ctx, c)
	if err != nil {
		return h.refuseTransferPreview(ctx, msg, c, err)
	}
	if hold, ok := ctx.Value(holdConfirmedKey{}).(*wf.AssistantHold); ok {
		if !slices.Equal(hold.Affected, affected) {
			return h.refuseTransferPreview(ctx, msg, c, repoerrors.ErrTaskTransferConflict)
		}
		c.ReviewedStepID = affected[len(affected)-1].ID
		c.ReviewedStepName = affected[len(affected)-1].Name
		return h.executeTransfer(ctx, msg, c)
	}
	return h.storeAssistantHold(ctx, msg, p, irreversibleActions[msg.Action], affected)
}

func (h *Handlers) refuseTransferPreview(ctx context.Context, msg *ws.Message, c models.TaskTransferCommand, err error) (*ws.Message, error) {
	result := models.TaskTransferAuditDenied
	if errors.Is(err, repoerrors.ErrTaskTransferConflict) {
		result = models.TaskTransferAuditConflict
	}
	if auditErr := h.taskSvc.AuditTaskTransferAttempt(ctx, c, result); auditErr != nil {
		h.logger.Error("audit rejected task transfer", zap.Error(auditErr))
	}
	return transferPreviewError(msg, err)
}

func transferPreviewError(msg *ws.Message, err error) (*ws.Message, error) {
	if errors.Is(err, repoerrors.ErrTaskTransferConflict) {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeConflict, "The task or destination changed. Review the transfer again.", nil)
	}
	return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeForbidden, "You need permission to edit tasks in both workspaces.", nil)
}

func (h *Handlers) transferPreview(ctx context.Context, c models.TaskTransferCommand) ([]wf.HoldObject, error) {
	compatible, err := h.taskSvc.TaskTransferCompatibleSteps(ctx, c.TaskID, c.DestinationWorkspaceID)
	if err != nil {
		return nil, err
	}
	task, err := h.taskSvc.GetTask(ctx, c.TaskID)
	if err != nil {
		return nil, err
	}
	if task == nil || task.WorkspaceID != c.ExpectedSourceWorkspaceID || task.WorkflowID != c.ExpectedSourceWorkflowID || task.WorkflowStepID != c.ExpectedSourceStepID || !task.UpdatedAt.Equal(c.ExpectedTaskUpdatedAt) {
		return nil, repoerrors.ErrTaskTransferConflict
	}
	from, err := h.transferLocation(ctx, c.ExpectedSourceWorkspaceID, c.ExpectedSourceWorkflowID, c.ExpectedSourceStepID, "")
	if err != nil {
		return nil, err
	}
	to, err := h.transferLocation(ctx, c.DestinationWorkspaceID, c.DestinationWorkflowID, c.DestinationStepID, strings.TrimSpace(c.DestinationStepName))
	if err != nil {
		return nil, err
	}
	if !slices.Contains(compatible[c.DestinationWorkflowID], to[2].ID) {
		return nil, repoerrors.ErrTaskTransferConflict
	}
	affected := []wf.HoldObject{{Kind: "task", ID: task.ID, Name: task.Title}}
	return append(append(affected, from...), to...), nil
}

func (h *Handlers) transferLocation(ctx context.Context, workspaceID, workflowID, stepID, name string) ([]wf.HoldObject, error) {
	workspace, err := h.taskSvc.GetWorkspace(ctx, workspaceID)
	if err != nil {
		return nil, err
	}
	flow, err := h.taskSvc.GetWorkflow(ctx, workflowID)
	if err != nil {
		return nil, err
	}
	if workspace == nil || flow == nil || flow.WorkspaceID != workspaceID {
		return nil, repoerrors.ErrTaskTransferConflict
	}
	steps, err := h.workflowSvc.ListStepsByWorkflow(ctx, workflowID)
	if err != nil {
		return nil, err
	}
	var selected *wf.WorkflowStep
	for _, step := range steps {
		if stepID != "" && step.ID != stepID || name != "" && step.Name != name {
			continue
		}
		if selected != nil {
			return nil, repoerrors.ErrTaskTransferConflict
		}
		selected = step
	}
	if selected == nil {
		return nil, repoerrors.ErrTaskTransferConflict
	}
	return []wf.HoldObject{{Kind: "workspace", ID: workspace.ID, Name: workspace.Name}, {Kind: "workflow", ID: flow.ID, Name: flow.Name}, {Kind: "workflow_step", ID: selected.ID, Name: selected.Name}}, nil
}
