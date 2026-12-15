package handlers

import (
	"context"
	"encoding/json"
	"errors"

	"github.com/kandev/kandev/internal/authz"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/task/contract"
	"github.com/kandev/kandev/internal/task/models"
	"github.com/kandev/kandev/internal/task/service"
	wf "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

type contentRequest struct {
	TaskID string `json:"task_id"`
	Key    string `json:"document_key"`
	Caller string `json:"caller_task_id"`
}

type contentReceipt struct {
	Target  contract.TaskContentVersion `json:"target"`
	Title   string                      `json:"title"`
	Created bool                        `json:"created"`
	Key     string                      `json:"key,omitempty"`
	Caller  string                      `json:"caller,omitempty"`
}

func (h *Handlers) registerContentInverses() {
	if h.workflowSvc == nil {
		return
	}
	h.workflowSvc.RegisterChangeInverse(wf.ChangeKindReviewPublish, h.undoReviewPublication)
	for _, kind := range []wf.ChangeKind{wf.ChangeKindPlanWrite, wf.ChangeKindWalkthroughWrite, wf.ChangeKindDocumentWrite} {
		h.workflowSvc.RegisterChangeInverse(kind, h.undoTaskContent)
	}
}

func (h *Handlers) contentTarget(ctx context.Context, workspace, id string) (contract.TaskContentVersion, error) {
	if h.taskSvc == nil || workspace == "" || id == "" {
		return contract.TaskContentVersion{}, wf.ErrChangeNotFound
	}
	if err := h.taskSvc.AuthorizeWorkspaceScope(ctx, workspace, authz.ScopeTaskWrite); err != nil {
		return contract.TaskContentVersion{}, err
	}
	task, err := h.taskSvc.GetTask(ctx, id)
	if err != nil || task == nil || task.WorkspaceID != workspace || task.WorkflowID == "" {
		return contract.TaskContentVersion{}, wf.ErrChangeNotFound
	}
	return contract.TaskContentVersion{TaskID: id, WorkspaceID: workspace, WorkflowID: task.WorkflowID}, nil
}

func (req *contentRequest) bindCaller(kind wf.ChangeKind, caller string) bool {
	if kind != wf.ChangeKindDocumentWrite {
		req.Key, req.Caller = "", ""
		return true
	}
	if req.Caller == "" {
		req.Caller = req.TaskID
	}
	return caller == "" || caller == req.Caller
}

func (h *Handlers) journalContent(kind wf.ChangeKind, handle ws.HandlerFunc) ws.HandlerFunc {
	return func(ctx context.Context, msg *ws.Message) (*ws.Message, error) {
		principal, ok := mcpscope.PrincipalFromContext(ctx)
		if !ok || !holdsInteractiveSurface(principal.Surface) {
			return handle(ctx, msg)
		}
		var req contentRequest
		if json.Unmarshal(msg.Payload, &req) != nil || req.TaskID == "" {
			return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "task_id is required", nil)
		}
		target, err := h.contentTarget(ctx, principal.WorkspaceID, req.TaskID)
		if err != nil || h.workflowSvc == nil {
			return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeForbidden, "You need permission to edit tasks in this workspace.", nil)
		}
		if !req.bindCaller(kind, principal.CallerTaskID) {
			return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeForbidden, "Only the current task may write its handoff documents.", nil)
		}
		edit := &contract.ContentWrite{Expected: target}
		before, err := h.readTaskContent(ctx, kind, req, &edit.Expected)
		if err != nil {
			return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeForbidden, "Cannot read the current task content for this edit.", nil)
		}
		response, err := handle(contract.WithContentWrite(ctx, edit), msg)
		if err == nil && response != nil && response.Type == ws.MessageTypeResponse && edit.Saved.ID != "" {
			after := contentReceipt{Target: edit.Saved, Title: edit.Title, Created: edit.Expected.ID == "", Key: req.Key, Caller: req.Caller}
			h.workflowSvc.RecordResourceChange(ctx, wf.ResourceChange{Kind: kind, WorkspaceID: target.WorkspaceID, ContainerID: target.WorkflowID, ResourceID: edit.Saved.ID, Before: before, After: after})
		}
		return response, err
	}
}

func (h *Handlers) readTaskContent(ctx context.Context, kind wf.ChangeKind, req contentRequest, v *contract.TaskContentVersion) (any, error) {
	switch kind {
	case wf.ChangeKindPlanWrite:
		if h.planService == nil {
			return nil, wf.ErrChangeNotFound
		}
		plan, err := h.planService.GetPlan(ctx, req.TaskID)
		if plan != nil {
			v.ID, v.UpdatedAt = plan.ID, plan.UpdatedAt
			v.WriteVersion, v.CommentsRevision = plan.WriteVersion, plan.CommentsRevision
		}
		return plan, err
	case wf.ChangeKindWalkthroughWrite:
		if h.walkthroughService == nil {
			return nil, wf.ErrChangeNotFound
		}
		item, err := h.walkthroughService.GetWalkthrough(ctx, req.TaskID)
		if item != nil {
			v.ID, v.UpdatedAt = item.ID, item.UpdatedAt
		}
		return item, err
	case wf.ChangeKindDocumentWrite:
		if h.handoffSvc == nil {
			return nil, wf.ErrChangeNotFound
		}
		doc, err := h.handoffSvc.GetDocumentForCaller(ctx, req.Caller, req.TaskID, req.Key)
		if errors.Is(err, service.ErrDocumentNotFound) {
			return nil, nil
		}
		if doc != nil {
			v.ID, v.UpdatedAt = doc.ID, doc.UpdatedAt
		}
		return doc, err
	}
	return nil, wf.ErrChangeNotFound
}

func (h *Handlers) undoTaskContent(ctx context.Context, c *wf.WorkspaceChange) error {
	var after contentReceipt
	if json.Unmarshal(c.After, &after) != nil {
		return wf.ErrChangeNotFound
	}
	v := after.Target
	if v.ID != c.ResourceID || v.WorkspaceID != c.WorkspaceID || v.WorkflowID != c.ContainerID || v.UpdatedAt.IsZero() {
		return wf.ErrChangeNotFound
	}
	target, err := h.contentTarget(ctx, c.WorkspaceID, v.TaskID)
	if err != nil {
		return err
	}
	if target.WorkflowID != c.ContainerID {
		return wf.ErrChangeResourceChanged
	}
	req := contentRequest{TaskID: v.TaskID, Caller: after.Caller, Key: after.Key}
	if _, err = h.readTaskContent(ctx, c.Kind, req, &target); err != nil {
		return err
	}
	if !after.matches(target) {
		return wf.ErrChangeResourceChanged
	}
	if after.Created {
		ctx = contract.WithReviewedTaskDeletion(ctx, v)
	} else {
		ctx = contract.WithContentWrite(ctx, &contract.ContentWrite{Expected: v})
	}
	err = h.restoreTaskContent(ctx, c, after)
	if errors.Is(err, contract.ErrContentChanged) || errors.Is(err, service.ErrTaskWalkthroughNotFound) || errors.Is(err, service.ErrTaskPlanNotFound) || errors.Is(err, service.ErrDocumentNotFound) {
		return wf.ErrChangeResourceChanged
	}
	return err
}

func (h *Handlers) restoreTaskContent(ctx context.Context, c *wf.WorkspaceChange, after contentReceipt) error {
	id := after.Target.TaskID
	switch c.Kind {
	case wf.ChangeKindPlanWrite:
		if after.Created {
			return h.planService.DeletePlan(ctx, id)
		}
		var old models.TaskPlan
		if json.Unmarshal(c.Before, &old) != nil || old.ID != c.ResourceID || old.TaskID != id {
			return wf.ErrChangeNotFound
		}
		_, err := h.planService.UpdatePlan(ctx, service.UpdatePlanRequest{TaskID: id, Title: old.Title, Content: old.Content, CreatedBy: old.CreatedBy, ForceNewRevision: true})
		return err
	case wf.ChangeKindWalkthroughWrite:
		if after.Created {
			return h.walkthroughService.DeleteWalkthrough(ctx, id)
		}
		var old models.TaskWalkthrough
		if json.Unmarshal(c.Before, &old) != nil || old.ID != c.ResourceID || old.TaskID != id {
			return wf.ErrChangeNotFound
		}
		_, err := h.walkthroughService.ShowWalkthrough(ctx, service.ShowWalkthroughRequest{TaskID: id, Title: old.Title, Steps: old.Steps})
		return err
	case wf.ChangeKindDocumentWrite:
		return h.restoreDocument(ctx, c, after)
	}
	return wf.ErrChangeNotFound
}

func (after contentReceipt) matches(target contract.TaskContentVersion) bool {
	v := after.Target
	return target.ID == v.ID && target.UpdatedAt.Equal(v.UpdatedAt) &&
		target.WriteVersion == v.WriteVersion && target.CommentsRevision == v.CommentsRevision
}

func (h *Handlers) restoreDocument(ctx context.Context, c *wf.WorkspaceChange, after contentReceipt) error {
	id := after.Target.TaskID
	var old models.TaskDocument
	if !after.Created {
		if json.Unmarshal(c.Before, &old) != nil || old.ID != c.ResourceID || old.TaskID != id || old.Key != after.Key {
			return wf.ErrChangeNotFound
		}
	}
	return h.handoffSvc.RestoreDocumentForCaller(ctx, after.Caller, id, after.Key, &old)
}
