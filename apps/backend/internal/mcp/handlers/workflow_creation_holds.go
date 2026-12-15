package handlers

import (
	"context"
	"strings"

	"github.com/kandev/kandev/internal/authz"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	wf "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

const workflowImportItem = "workflow_import"

// Creation and import validate their typed payloads before preparing a card.
func (h *Handlers) workflowCreationScope(ctx context.Context, msg *ws.Message, workspaceID string) (mcpscope.Principal, *ws.Message) {
	p, ok := mcpscope.PrincipalFromContext(ctx)
	if !ok || !holdsInteractiveSurface(p.Surface) {
		return mcpscope.Principal{}, nil
	}
	if p.WorkspaceID == "" || p.WorkspaceID != workspaceID || h.taskSvc == nil || h.taskSvc.AuthorizeWorkspaceScope(ctx, workspaceID, authz.ScopeRepositoryManage) != nil {
		return p, taskRequestError(msg, ws.ErrorCodeForbidden, "you need repository management permission in this workspace to create workflows")
	}
	if h.workflowSvc == nil || h.workflowSvc.EnsureWorkspaceMutable(ctx, workspaceID) != nil {
		return p, taskRequestError(msg, ws.ErrorCodeForbidden, "workflows cannot be changed in this workspace")
	}
	return p, nil
}

func (h *Handlers) holdWorkflowCreation(ctx context.Context, msg *ws.Message, workspaceID, name string) (*ws.Message, error) {
	p, resp := h.workflowCreationScope(ctx, msg, workspaceID)
	if resp != nil || p.WorkspaceID == "" {
		return resp, nil
	}
	if strings.TrimSpace(name) == "" {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "workflow name is required", nil)
	}
	if ctx.Value(holdConfirmedKey{}) != nil {
		return nil, nil
	}
	return h.storeAssistantHold(ctx, msg, p, irreversibleActions[msg.Action], []wf.HoldObject{{Kind: "workflow", ID: workspaceID, Name: name}})
}

func (h *Handlers) runWorkflowImport(ctx context.Context, msg *ws.Message, workspaceID string, export *wf.WorkflowExport) (*ws.Message, error) {
	p, resp := h.workflowCreationScope(ctx, msg, workspaceID)
	if resp != nil {
		return resp, nil
	}
	var approved []string
	if p.WorkspaceID != "" {
		hold, ok := ctx.Value(holdConfirmedKey{}).(*wf.AssistantHold)
		if !ok {
			return h.holdWorkflowImport(ctx, msg, p, export)
		}
		approved = []string{}
		for _, item := range hold.Affected {
			if item.Kind == workflowImportItem {
				approved = append(approved, item.Name)
			}
		}
	}
	result, err := h.workflowSvc.ImportReviewedWorkflows(ctx, workspaceID, export, approved)
	if err != nil {
		return h.workflowScopeError(msg, err, "Failed to import workflows")
	}
	return ws.NewResponse(msg.ID, msg.Action, result)
}

func (h *Handlers) holdWorkflowImport(ctx context.Context, msg *ws.Message, p mcpscope.Principal, export *wf.WorkflowExport) (*ws.Message, error) {
	names, skipped, err := h.workflowSvc.PreviewWorkflowNames(ctx, p.WorkspaceID, export)
	if err != nil {
		return h.workflowScopeError(msg, err, "Failed to preview workflows")
	}
	if len(names) == 0 {
		return ws.NewResponse(msg.ID, msg.Action, map[string]any{"created": []string{}, "skipped": skipped})
	}
	objects := make([]wf.HoldObject, 0, len(export.Workflows))
	for _, name := range names {
		objects = append(objects, wf.HoldObject{Kind: workflowImportItem, ID: p.WorkspaceID, Name: name})
	}
	for _, name := range skipped {
		objects = append(objects, wf.HoldObject{Kind: "workflow_skip", ID: p.WorkspaceID, Name: name})
	}
	return h.storeAssistantHold(ctx, msg, p, irreversibleActions[msg.Action], objects)
}
