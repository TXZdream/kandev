package handlers

import (
	"context"
	"fmt"
	"slices"

	"github.com/kandev/kandev/internal/authz"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/task/models"
	wf "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

func isReviewLinkAction(action string) bool {
	switch action {
	case ws.ActionMCPManageTaskChangeRequest, ws.ActionMCPLinkTaskPR, ws.ActionMCPUnlinkTaskPR, ws.ActionMCPReplaceTaskPR:
		return true
	}
	return false
}

func (h *Handlers) reviewLinkRequest(ctx context.Context, msg *ws.Message) (TaskChangeLinkRequest, *ws.Message, error) {
	if msg.Action == ws.ActionMCPManageTaskChangeRequest {
		payload, resp, err := h.parseTaskChangeRequestPayload(ctx, msg)
		return payload.request(), resp, err
	}
	req, resp, err := h.taskChangeLinkRequest(ctx, msg, msg.Action == ws.ActionMCPReplaceTaskPR)
	switch msg.Action {
	case ws.ActionMCPLinkTaskPR:
		req.Operation = taskChangeOperationLink
	case ws.ActionMCPUnlinkTaskPR:
		req.Operation = taskChangeOperationUnlink
	case ws.ActionMCPReplaceTaskPR:
		req.Operation = taskChangeOperationReplace
	}
	return req, resp, err
}

func (h *Handlers) holdReviewLink(ctx context.Context, msg *ws.Message) (*ws.Message, error) {
	p, ok := mcpscope.PrincipalFromContext(ctx)
	if !ok || !holdsInteractiveSurface(p.Surface) {
		return nil, nil
	}
	req, resp, err := h.reviewLinkRequest(ctx, msg)
	if resp != nil || err != nil {
		return resp, err
	}
	if h.taskChangeLinks == nil {
		return taskChangeLinksUnavailable(msg)
	}
	if req.Old != nil && req.Old.Provider != req.Link.Provider {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "replacement must use the same provider", nil)
	}
	caller, resp := h.verifyTaskCaller(ctx, msg, p.CallerTaskID, p.CallerSessionID)
	if resp != nil {
		return resp, nil
	}
	if caller.WorkspaceID != p.WorkspaceID || h.taskSvc.AuthorizeTaskScope(ctx, req.TaskID, authz.ScopeTaskWrite) != nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeForbidden, "you need permission to edit tasks to change review links", nil)
	}
	affected, resp := h.reviewLinkObjects(ctx, msg, req, p.WorkspaceID)
	if resp != nil {
		return resp, nil
	}
	if confirmed, ok := ctx.Value(holdConfirmedKey{}).(*wf.AssistantHold); ok {
		if !slices.Equal(affected, confirmed.Affected) {
			return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeConflict, "the task or review links changed", nil)
		}
		return nil, nil
	}
	return h.storeAssistantHold(ctx, msg, p, reviewLinkSummary(req.Operation), affected)
}

func reviewLinkSummary(op string) string {
	switch op {
	case taskChangeOperationReplace:
		return irreversibleActions[ws.ActionMCPReplaceTaskPR]
	case taskChangeOperationUnlink:
		return irreversibleActions[ws.ActionMCPUnlinkTaskPR]
	default:
		return irreversibleActions[ws.ActionMCPLinkTaskPR]
	}
}

func (h *Handlers) reviewLinkObjects(ctx context.Context, msg *ws.Message, req TaskChangeLinkRequest, workspace string) ([]wf.HoldObject, *ws.Message) {
	task, err := h.taskSvc.GetTask(ctx, req.TaskID)
	if err != nil || task == nil || task.WorkspaceID != workspace {
		return nil, taskRequestError(msg, ws.ErrorCodeForbidden, "task unavailable")
	}
	links, err := h.taskChangeLinks.ListTaskChanges(ctx, task.ID)
	if err != nil {
		return nil, taskRequestError(msg, ws.ErrorCodeConflict, "cannot verify review links")
	}
	affected := []wf.HoldObject{{Kind: "task", ID: task.ID, Name: task.Title}}
	if req.Old != nil {
		if !slices.Contains(links, *req.Old) {
			return nil, taskRequestError(msg, ws.ErrorCodeConflict, "previous review link no longer exists")
		}
		affected = append(affected, reviewLinkObject("review_old", *req.Old, ""))
	}
	linked := slices.Contains(links, req.Link)
	if req.Operation == taskChangeOperationUnlink {
		if !linked {
			return nil, taskRequestError(msg, ws.ErrorCodeConflict, "review link no longer exists")
		}
		return append(affected, reviewLinkObject("review_unlink", req.Link, "")), nil
	}
	name, ok := h.reviewRepository(ctx, task, req.Link.RepositoryID)
	if !ok {
		return nil, taskRequestError(msg, ws.ErrorCodeValidation, taskChangeRepositoryIDValidationMessage)
	}
	kind := "review_link"
	if linked {
		kind = "review_link_existing"
	}
	return append(affected, reviewLinkObject(kind, req.Link, name)), nil
}

func (h *Handlers) reviewRepository(ctx context.Context, task *models.Task, id string) (string, bool) {
	if !slices.ContainsFunc(task.Repositories, func(r *models.TaskRepository) bool { return r.RepositoryID == id }) {
		return "", false
	}
	repo, err := h.taskSvc.GetRepository(ctx, id)
	if err != nil || repo == nil || repo.WorkspaceID != task.WorkspaceID {
		return "", false
	}
	if hold, ok := ctx.Value(holdConfirmedKey{}).(*wf.AssistantHold); ok && repo.UpdatedAt.After(hold.CreatedAt) {
		return "", false
	}
	return repo.Name, true
}

func reviewLinkObject(kind string, link TaskChangeLink, name string) wf.HoldObject {
	label := "GitHub #"
	if link.Provider == TaskChangeRequestProviderGitLab {
		label = "GitLab !"
	}
	if name != "" {
		name += " "
	}
	return wf.HoldObject{Kind: kind, ID: link.RepositoryID, Name: fmt.Sprintf("%s%s%d (%s)", name, label, link.Number, link.RepositoryID)}
}
