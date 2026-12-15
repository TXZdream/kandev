package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"reflect"
	"sort"

	"github.com/kandev/kandev/internal/authz"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/task/contract"
	wf "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

type heldReviewAutomation struct {
	Request  json.RawMessage
	Snapshot contract.ReviewAutomationSnapshot
}

type reviewSelection struct {
	TaskChangeRequestAutomationRequest
	project string
}

func isReviewAutomation(action string) bool {
	switch action {
	case ws.ActionMCPUpdateTaskChangeRequestAutomation, ws.ActionMCPUpdateTaskPRAutomation, ws.ActionMCPUpdateTaskMRAutomation:
		return true
	}
	return false
}

func restoreReviewAutomation(ctx context.Context, hold *wf.AssistantHold) (context.Context, json.RawMessage, error) {
	var call heldReviewAutomation
	if json.Unmarshal(hold.Payload, &call) != nil || len(call.Request) == 0 || len(call.Snapshot) == 0 {
		return ctx, nil, contract.ErrReviewChanged
	}
	return contract.WithReviewAutomation(ctx, call.Snapshot), call.Request, nil
}

func parseReviewSelection(msg *ws.Message, taskID string) (reviewSelection, *ws.Message, error) {
	if msg.Action == ws.ActionMCPUpdateTaskChangeRequestAutomation {
		req, resp, err := parseTaskChangeRequestAutomationPayload(msg)
		return reviewSelection{TaskChangeRequestAutomationRequest: req}, resp, err
	}
	var selection reviewSelection
	fields, err := taskChangeRequestFields(msg.Payload)
	var id string
	if err != nil || json.Unmarshal(fields["task_id"], &id) != nil || id != taskID {
		return selection, taskRequestError(msg, ws.ErrorCodeForbidden, "review automation is limited to the current task"), nil
	}
	delete(fields, "task_id")
	if !selection.parseProviderTarget(msg.Action, fields) {
		return selection, taskRequestError(msg, ws.ErrorCodeValidation, "incomplete review identity"), nil
	}
	selection.Patch, err = parseTaskChangeRequestAutomationPatch(fields)
	if err != nil {
		return selection, taskRequestError(msg, ws.ErrorCodeValidation, "invalid review automation options"), nil
	}
	return selection, nil, nil
}

func (s *reviewSelection) parseProviderTarget(action string, fields map[string]json.RawMessage) bool {
	provider, key := TaskChangeRequestProviderGitHub, "pr_number"
	if action == ws.ActionMCPUpdateTaskMRAutomation {
		provider, key = TaskChangeRequestProviderGitLab, "mr_iid"
	}
	if fields["repository_id"] == nil && fields[key] == nil && fields["project_path"] == nil {
		s.Target = TaskChangeRequestAutomationTarget{Scope: TaskChangeRequestAutomationScopeTask, Providers: []string{provider}}
		return true
	}
	s.Target.Scope, s.Target.Provider = TaskChangeRequestAutomationScopeAssociation, provider
	var err error
	if provider == TaskChangeRequestProviderGitLab {
		s.project, err = requiredAutomationString(fields, "project_path")
		if err != nil {
			return false
		}
		delete(fields, "project_path")
	}
	s.Target.RepositoryID, err = requiredAutomationString(fields, "repository_id")
	if err != nil {
		return false
	}
	s.Target.Number, err = requiredAutomationNumber(fields, key)
	delete(fields, key)
	delete(fields, "repository_id")
	return err == nil
}

func (h *Handlers) holdReviewAutomation(ctx context.Context, msg *ws.Message) (*ws.Message, error) {
	p, ok := mcpscope.PrincipalFromContext(ctx)
	if !ok || !holdsInteractiveSurface(p.Surface) {
		return nil, nil
	}
	selection, resp, err := parseReviewSelection(msg, p.CallerTaskID)
	if resp != nil || err != nil {
		return resp, err
	}
	caller, resp := h.verifyTaskCaller(ctx, msg, p.CallerTaskID, p.CallerSessionID)
	if resp != nil {
		return resp, nil
	}
	if caller.WorkspaceID != p.WorkspaceID || h.taskSvc.AuthorizeTaskScope(ctx, caller.ID, authz.ScopeTaskWrite) != nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeForbidden, "you need permission to edit tasks to change review automation", nil)
	}
	if h.taskChangeRequestReader == nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeUnavailable, "review automation is unavailable", nil)
	}
	current, err := h.taskChangeRequestReader.GetTaskChangeRequests(ctx, caller.ID)
	if err != nil || current.TaskID != caller.ID {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeUnavailable, "could not check linked reviews", nil)
	}
	snapshot, objects, err := selection.preview(current)
	if err != nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, err.Error(), nil)
	}
	objects = append([]wf.HoldObject{{Kind: "review_automation", ID: caller.ID, Name: caller.Title}}, objects...)
	if confirmed, ok := ctx.Value(holdConfirmedKey{}).(*wf.AssistantHold); ok {
		if !sameReviewApproval(confirmed, snapshot, objects) {
			return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeConflict, "review automation changed since preview", nil)
		}
		return nil, nil
	}
	stored := *msg
	stored.Payload, err = json.Marshal(heldReviewAutomation{Request: msg.Payload, Snapshot: snapshot})
	if err != nil {
		return nil, err
	}
	return h.storeAssistantHold(ctx, &stored, p, irreversibleActions[msg.Action], objects)
}

func (s reviewSelection) preview(current TaskChangeRequestReadResponse) (contract.ReviewAutomationSnapshot, []wf.HoldObject, error) {
	providers := s.Target.Providers
	if s.Target.Scope == TaskChangeRequestAutomationScopeAssociation {
		providers = []string{s.Target.Provider}
	}
	snapshot := contract.ReviewAutomationSnapshot{}
	var objects []wf.HoldObject
	for _, provider := range providers {
		state, err := s.reviewedProvider(current, provider)
		if err != nil {
			return nil, nil, err
		}
		snapshot[provider] = state
		name, mark := "GitHub", "#"
		if provider == TaskChangeRequestProviderGitLab {
			name, mark = "GitLab", "!"
		}
		if s.Patch.AutoFixPromptOverride != nil {
			objects = append(objects, wf.HoldObject{Kind: "review_prompt", ID: provider, Name: name})
		}
		for _, change := range state.Reviews {
			repo := change.RepositoryID
			if change.ProjectPath != "" {
				repo = change.ProjectPath
			}
			objects = append(objects, wf.HoldObject{Kind: "review_target", ID: change.RepositoryID, Name: fmt.Sprintf("%s %s%d (%s)", name, mark, change.Number, repo)})
		}
	}
	for _, sw := range []struct {
		id    string
		value *bool
	}{
		{"auto_fix_enabled", s.Patch.AutoFixEnabled}, {"auto_merge_enabled", s.Patch.AutoMergeEnabled},
		{"prompt_on_review_requested", s.Patch.PromptOnReviewRequested}, {"prompt_on_merged", s.Patch.PromptOnMerged}, {"prompt_on_closed", s.Patch.PromptOnClosed},
	} {
		if sw.value != nil {
			objects = append(objects, wf.HoldObject{Kind: "review_switch", ID: sw.id, Name: automationState(*sw.value)})
		}
	}
	return snapshot, objects, nil
}

func (s reviewSelection) reviewedProvider(current TaskChangeRequestReadResponse, provider string) (contract.ReviewedProvider, error) {
	state := providerState(current, provider)
	if state.TaskID == "" {
		return state, errors.New("review provider unavailable")
	}
	patch := s.Patch
	patch.AutoFixPromptOverride = nil
	if !patch.HasAny() && s.Target.Scope == TaskChangeRequestAutomationScopeTask {
		return state, nil
	}
	for _, review := range current.ChangeRequests {
		if review.Provider != provider || !s.matches(review) {
			continue
		}
		item, err := reviewedChange(review)
		if err != nil {
			return state, err
		}
		state.Reviews = append(state.Reviews, item)
	}
	if len(state.Reviews) == 0 || (s.Target.Scope == TaskChangeRequestAutomationScopeAssociation && len(state.Reviews) != 1) {
		return state, errors.New("expected linked reviews are missing or ambiguous")
	}
	sort.Slice(state.Reviews, func(i, j int) bool {
		a, b := state.Reviews[i], state.Reviews[j]
		if a.RepositoryID != b.RepositoryID {
			return a.RepositoryID < b.RepositoryID
		}
		if a.ProjectPath != b.ProjectPath {
			return a.ProjectPath < b.ProjectPath
		}
		return a.Number < b.Number
	})
	return state, nil
}

func (s reviewSelection) matches(review TaskChangeRequest) bool {
	if s.Target.Scope == TaskChangeRequestAutomationScopeTask {
		return true
	}
	if review.Number != s.Target.Number {
		return false
	}
	if s.project != "" {
		return s.project == review.ProviderProjectPath && s.Target.RepositoryID == review.ProviderRepositoryID
	}
	return review.RepositoryID != nil && *review.RepositoryID == s.Target.RepositoryID
}

func reviewedChange(review TaskChangeRequest) (contract.ReviewedChange, error) {
	a := review.Automation
	if review.IdentityStatus != TaskChangeRequestIdentityResolved || review.RepositoryID == nil || a == nil || a.AutoFixEnabled == nil || a.AutoMergeEnabled == nil || a.PromptOnReviewRequested == nil || a.PromptOnMerged == nil || a.PromptOnClosed == nil {
		return contract.ReviewedChange{}, errors.New("review identity or automation options are unavailable")
	}
	item := contract.ReviewedChange{RepositoryID: *review.RepositoryID, Number: review.Number, HeadSHA: review.HeadSHA, AutoFix: *a.AutoFixEnabled, AutoMerge: *a.AutoMergeEnabled, OnReview: *a.PromptOnReviewRequested, OnMerged: *a.PromptOnMerged, OnClosed: *a.PromptOnClosed}
	if review.Provider == TaskChangeRequestProviderGitLab {
		item.ProjectPath = review.ProviderProjectPath
		item.RepositoryID = review.ProviderRepositoryID
	}
	return item, nil
}

func sameReviewApproval(confirmed *wf.AssistantHold, snapshot contract.ReviewAutomationSnapshot, objects []wf.HoldObject) bool {
	var held heldReviewAutomation
	return json.Unmarshal(confirmed.Payload, &held) == nil && reflect.DeepEqual(snapshot, held.Snapshot) && reflect.DeepEqual(objects, confirmed.Affected)
}

func providerState(current TaskChangeRequestReadResponse, provider string) contract.ReviewedProvider {
	for _, setting := range current.ProviderSettings {
		if setting.Provider == provider && setting.Available && setting.Status == TaskChangeRequestProviderStatusAvailable {
			return contract.ReviewedProvider{TaskID: current.TaskID, PromptHash: contract.ReviewPromptHash(setting.AutoFixPromptOverride)}
		}
	}
	return contract.ReviewedProvider{}
}
