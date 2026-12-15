package handlers

import (
	"context"
	"encoding/json"
	"net/url"
	"slices"
	"strings"

	"github.com/kandev/kandev/internal/authz"
	"github.com/kandev/kandev/internal/common/securityutil"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/task/service"
	wf "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

func isSourceAction(action string) bool {
	return action == ws.ActionMCPAddWorkspaceSources || action == ws.ActionMCPAddBranchToTask
}

func (h *Handlers) holdWorkspaceSources(ctx context.Context, msg *ws.Message) (*ws.Message, error) {
	p, ok := mcpscope.PrincipalFromContext(ctx)
	if !ok || !holdsInteractiveSurface(p.Surface) {
		return nil, nil
	}
	req, sources, branch, response := sourceHoldRequest(msg, p)
	if response != nil {
		return response, nil
	}
	target, response := h.sourceHoldTarget(ctx, msg, p, req)
	if response != nil {
		return response, nil
	}
	affected := []wf.HoldObject{target}
	if branch != nil {
		source, valid := h.branchSource(ctx, *branch)
		if !valid {
			return newWorkspaceSourceError(msg, ws.ErrorCodeValidation, "specify one available repository or worktree"), nil
		}
		sources = []service.WorkspaceSourceInput{source}
	}
	for _, source := range sources {
		objects, valid := h.sourceObjects(ctx, p.WorkspaceID, source)
		if !valid {
			return newWorkspaceSourceError(msg, ws.ErrorCodeValidation, "invalid or unavailable workspace source"), nil
		}
		affected = append(affected, objects...)
	}
	if confirmed, ok := ctx.Value(holdConfirmedKey{}).(*wf.AssistantHold); ok {
		if !slices.Equal(confirmed.Affected, affected) {
			return newWorkspaceSourceError(msg, ws.ErrorCodeConflict, "workspace sources changed"), nil
		}
		return nil, nil
	}
	return h.storeAssistantHold(ctx, msg, p, irreversibleActions[msg.Action], affected)
}

func sourceHoldRequest(msg *ws.Message, p mcpscope.Principal) (addWorkspaceSourcesRequest, []service.WorkspaceSourceInput, *addBranchRequest, *ws.Message) {
	if msg.Action == ws.ActionMCPAddWorkspaceSources {
		req, sources, response := parseAddWorkspaceSourcesRequest(msg)
		for _, s := range sources {
			if s.Kind != service.WorkspaceSourceRepository {
				continue
			}
			locations := boolCount(s.RepositoryID != "", s.LocalPath != "", s.GitHubURL != "" || s.RemoteURL != "")
			if locations != 1 || (s.GitHubURL != "" && s.RemoteURL != "" && s.GitHubURL != s.RemoteURL) {
				return req, nil, nil, newWorkspaceSourceError(msg, ws.ErrorCodeValidation, "specify exactly one repository location")
			}
		}
		return req, sources, nil, response
	}
	var b addBranchRequest
	req := addWorkspaceSourcesRequest{TaskID: p.CallerTaskID, CallerTaskID: p.CallerTaskID, CallerSessionID: p.CallerSessionID}
	if json.Unmarshal(msg.Payload, &b) != nil || b.TaskID != p.CallerTaskID {
		return req, nil, nil, newWorkspaceSourceError(msg, ws.ErrorCodeForbidden, "branches can only be attached to the calling task")
	}
	return req, nil, &b, nil
}

func (h *Handlers) branchSource(ctx context.Context, b addBranchRequest) (service.WorkspaceSourceInput, bool) {
	source := service.WorkspaceSourceInput{Kind: service.WorkspaceSourceRepository, RepositoryID: b.RepositoryID, LocalPath: b.LocalPath, GitHubURL: b.GitHubURL, BaseBranch: b.BaseBranch, CheckoutBranch: b.CheckoutBranch}
	n := boolCount(b.RepositoryID != "", b.LocalPath != "", b.GitHubURL != "", b.WorktreePath != "")
	if n > 1 {
		return source, false
	}
	if b.WorktreePath != "" {
		preview, err := h.taskSvc.PreviewReportedWorktree(ctx, b.TaskID, b.WorktreePath, b.CheckoutBranch)
		preview.BaseBranch = b.BaseBranch
		return preview, err == nil
	}
	if n == 0 {
		rows, err := h.taskSvc.ListTaskRepositories(ctx, b.TaskID)
		if err != nil || len(rows) == 0 {
			return source, false
		}
		source.RepositoryID = rows[0].RepositoryID
		for _, row := range rows {
			if row.RepositoryID != source.RepositoryID {
				return source, false
			}
		}
	}
	return source, true
}

func (h *Handlers) sourceObjects(ctx context.Context, workspace string, s service.WorkspaceSourceInput) ([]wf.HoldObject, bool) {
	if s.Kind == service.WorkspaceSourceFolder {
		path, err := service.CanonicalWorkspaceFolder(s.LocalPath)
		return []wf.HoldObject{{Kind: "folder", ID: path, Name: s.DisplayName}}, err == nil
	}
	objects, ok := h.repositoryObjects(ctx, workspace, &s)
	if !ok {
		return nil, false
	}
	for _, b := range []wf.HoldObject{{Kind: keyBaseBranch, ID: s.BaseBranch}, {Kind: keyCheckoutBranch, ID: s.CheckoutBranch}} {
		if b.ID == "" {
			continue
		}
		if !securityutil.IsValidBranchName(b.ID) {
			return nil, false
		}
		objects = append(objects, b)
	}
	return objects, true
}

func (h *Handlers) repositoryObjects(ctx context.Context, workspace string, s *service.WorkspaceSourceInput) ([]wf.HoldObject, bool) {
	if s.RepositoryID != "" {
		repo, err := h.taskSvc.GetRepository(ctx, s.RepositoryID)
		if err != nil || repo == nil || repo.WorkspaceID != workspace {
			return nil, false
		}
		if confirmed, ok := ctx.Value(holdConfirmedKey{}).(*wf.AssistantHold); ok && repo.UpdatedAt.After(confirmed.CreatedAt) {
			return nil, false
		}
		if s.BaseBranch == "" {
			s.BaseBranch = repo.DefaultBranch
		}
		objects := []wf.HoldObject{{Kind: "repository", ID: repo.ID, Name: repo.Name}}
		if s.LocalPath != "" {
			objects = append(objects, wf.HoldObject{Kind: "worktree", ID: s.LocalPath})
		}
		return objects, true
	}
	if s.LocalPath != "" {
		path, err := service.CanonicalWorkspaceFolder(s.LocalPath)
		return []wf.HoldObject{{Kind: "repository", ID: path}}, err == nil
	}
	remote := s.RemoteURL
	if remote == "" {
		remote = s.GitHubURL
	}
	return []wf.HoldObject{{Kind: "repository", ID: remote}}, safeSourceRemote(remote)
}

func safeSourceRemote(raw string) bool {
	if strings.HasPrefix(raw, "git@") && !strings.ContainsAny(raw, "?#") {
		host, path, ok := strings.Cut(raw[4:], ":")
		return ok && host != "" && path != "" && !strings.ContainsAny(host, "/@")
	}
	u, err := url.Parse(raw)
	if err != nil || u.Hostname() == "" || u.Path == "" || u.RawQuery != "" || u.Fragment != "" {
		return false
	}
	if u.Scheme == "ssh" {
		return u.User == nil || u.User.String() == "git"
	}
	return (u.Scheme == "https" || u.Scheme == "http") && u.User == nil
}

func (h *Handlers) sourceHoldTarget(ctx context.Context, msg *ws.Message, p mcpscope.Principal, req addWorkspaceSourcesRequest) (wf.HoldObject, *ws.Message) {
	if req.CallerTaskID != p.CallerTaskID || req.CallerSessionID != p.CallerSessionID {
		return wf.HoldObject{}, newWorkspaceSourceError(msg, ws.ErrorCodeForbidden, "invalid source caller")
	}
	caller, response := h.verifyWorkspaceSourceCaller(ctx, msg, req)
	if response != nil {
		return wf.HoldObject{}, response
	}
	target, _, response := h.authorizeWorkspaceSourceTarget(ctx, msg, req, caller)
	if response != nil {
		return wf.HoldObject{}, response
	}
	if target.WorkspaceID != p.WorkspaceID || h.taskSvc.AuthorizeTaskScope(ctx, target.ID, authz.ScopeRepositoryManage) != nil {
		return wf.HoldObject{}, newWorkspaceSourceError(msg, ws.ErrorCodeForbidden, "cannot manage workspace sources")
	}
	return wf.HoldObject{Kind: "task", ID: target.ID, Name: target.Title}, nil
}
