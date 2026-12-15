package handlers

import (
	"context"
	"encoding/json"
	"errors"

	"github.com/kandev/kandev/internal/agentctl/types/streams"
	"github.com/kandev/kandev/internal/authz"
	mcporigin "github.com/kandev/kandev/internal/mcp/origin"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/task/contract"
	"github.com/kandev/kandev/internal/task/models"
	"github.com/kandev/kandev/internal/task/service"
	wf "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

// Operator review controls share the dispatcher with the publish tool, but
// cannot be invoked by an MCP execution or an external MCP transport.
func (h *Handlers) authorizeReviewControl(ctx context.Context, msg *ws.Message) *ws.Message {
	_, agent := mcpscope.PrincipalFromContext(ctx)
	_, execution := streams.MCPExecutionContextFromContext(ctx)
	if agent || execution || mcporigin.IsTrustedExternalTransport(ctx) || mcporigin.IsTrustedInternalCall(ctx) {
		return wsError(msg.ID, msg.Action, ws.ErrorCodeUnknownAction, "Unknown action")
	}
	var target struct {
		TaskID    string `json:"task_id"`
		RunID     string `json:"run_id"`
		FindingID string `json:"finding_id"`
	}
	if json.Unmarshal(msg.Payload, &target) != nil {
		return wsError(msg.ID, msg.Action, ws.ErrorCodeBadRequest, "Invalid review request")
	}
	var err error
	switch msg.Action {
	case ws.ActionTaskReviewCancel:
		target.TaskID, err = h.reviewService.RunTaskID(ctx, target.RunID)
	case ws.ActionTaskReviewFindingUpdate:
		target.TaskID, err = h.reviewService.FindingTaskID(ctx, target.FindingID)
	}
	if err != nil || target.TaskID == "" || h.taskSvc == nil || h.taskSvc.AuthorizeTaskScope(ctx, target.TaskID, authz.ScopeTaskWrite) != nil {
		return wsError(msg.ID, msg.Action, ws.ErrorCodeForbidden, "You need permission to edit this task.")
	}
	return nil
}

func (h *Handlers) publishReview(ctx context.Context, req service.PublishFindingsRequest) (*models.TaskReviewRun, []*models.TaskReviewFinding, error) {
	if h.taskSvc == nil || h.taskSvc.AuthorizeTaskScope(ctx, req.TaskID, authz.ScopeTaskWrite) != nil {
		return nil, nil, service.ErrAccessDenied
	}
	p, ok := mcpscope.PrincipalFromContext(ctx)
	if !ok || !holdsInteractiveSurface(p.Surface) {
		return h.reviewService.PublishFindings(ctx, req)
	}
	target, err := h.contentTarget(ctx, p.WorkspaceID, req.TaskID)
	if err != nil || h.workflowSvc == nil {
		return nil, nil, service.ErrAccessDenied
	}
	if req.SessionID != "" && req.SessionID != p.CallerSessionID {
		return nil, nil, service.ErrAccessDenied
	}
	req.SessionID = p.CallerSessionID
	req.Publication = &models.ReviewPublication{TaskID: req.TaskID, WorkspaceID: target.WorkspaceID, WorkflowID: target.WorkflowID}
	run, findings, err := h.reviewService.PublishFindings(ctx, req)
	if err != nil {
		return nil, nil, err
	}
	h.workflowSvc.RecordResourceChange(ctx, wf.ResourceChange{
		WorkspaceID: target.WorkspaceID, ContainerID: target.WorkflowID, ResourceID: req.TaskID, Kind: wf.ChangeKindReviewPublish,
		Before: req.Publication, After: map[string]any{"title": req.Publication.TaskTitle, "finding_count": len(findings)},
	})
	return run, findings, nil
}

func (h *Handlers) undoReviewPublication(ctx context.Context, c *wf.WorkspaceChange) error {
	var p models.ReviewPublication
	if h.reviewService == nil || json.Unmarshal(c.Before, &p) != nil || p.RunID == "" || p.Version == "" || p.WorkspaceID != c.WorkspaceID || p.WorkflowID != c.ContainerID || p.TaskID != c.ResourceID {
		return wf.ErrChangeNotFound
	}
	target, err := h.contentTarget(ctx, c.WorkspaceID, p.TaskID)
	if err != nil {
		return err
	}
	if target.WorkflowID != p.WorkflowID {
		return wf.ErrChangeResourceChanged
	}
	if err := h.taskSvc.AuthorizeTaskScope(ctx, p.TaskID, authz.ScopeTaskWrite); err != nil {
		return err
	}
	err = h.reviewService.UndoPublication(ctx, &p)
	if errors.Is(err, contract.ErrContentChanged) {
		return wf.ErrChangeResourceChanged
	}
	return err
}
