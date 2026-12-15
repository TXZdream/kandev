package service

import (
	"context"
	"encoding/json"
	"errors"

	"github.com/kandev/kandev/internal/authz"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/task/models"
	"github.com/kandev/kandev/internal/task/repository/repoerrors"
	wfmodels "github.com/kandev/kandev/internal/workflow/models"
)

type workflowMetadata struct {
	WorkflowName   string  `json:"workflow_name"`
	Name           *string `json:"name,omitempty"`
	Description    *string `json:"description,omitempty"`
	Prompt         *string `json:"prompt,omitempty"`
	AgentProfileID *string `json:"agent_profile_id,omitempty"`
}

// The version fence ties the change receipt to the row it actually replaced.
func (s *Service) prepareWorkflowMetadata(ctx context.Context, w *models.Workflow, req *UpdateWorkflowRequest) (*UpdateWorkflowRequest, func(*models.Workflow), error) {
	principal, ok := mcpscope.PrincipalFromContext(ctx)
	if !ok || wfmodels.JournalDisabled(ctx) || s.workflowChangeJournal == nil {
		return req, func(*models.Workflow) {}, nil
	}
	if principal.WorkspaceID != w.WorkspaceID {
		return nil, nil, repoerrors.ErrWorkflowNotFound
	}
	if err := s.AuthorizeWorkspaceScope(ctx, w.WorkspaceID, authz.ScopeWorkspaceManage); err != nil {
		return nil, nil, err
	}
	prior := *w
	guarded := *req
	if guarded.ExpectedUpdatedAt == nil {
		guarded.ExpectedUpdatedAt = &prior.UpdatedAt
	}
	return &guarded, func(saved *models.Workflow) { s.recordWorkflowMetadata(ctx, &prior, saved) }, nil
}

func (s *Service) recordWorkflowMetadata(ctx context.Context, prior, current *models.Workflow) {
	before, after := workflowMetadata{WorkflowName: prior.Name}, workflowMetadata{WorkflowName: current.Name}
	before.Name, after.Name = changedValues(prior.Name, current.Name)
	before.Description, after.Description = changedValues(prior.Description, current.Description)
	before.Prompt, after.Prompt = changedValues(prior.Prompt, current.Prompt)
	before.AgentProfileID, after.AgentProfileID = changedValues(prior.AgentProfileID, current.AgentProfileID)
	if after.Name == nil && after.Description == nil && after.Prompt == nil && after.AgentProfileID == nil {
		return
	}
	s.workflowChangeJournal.RecordResourceChange(ctx, wfmodels.ResourceChange{
		WorkspaceID: current.WorkspaceID, Kind: wfmodels.ChangeKindWorkflowUpdate, ContainerID: current.ID, ResourceID: current.ID, Before: before, After: after,
	})
}

func (e workflowMetadata) matches(w *models.Workflow) bool {
	return fieldMatches(e.Name, w.Name) && fieldMatches(e.Description, w.Description) && fieldMatches(e.Prompt, w.Prompt) && fieldMatches(e.AgentProfileID, w.AgentProfileID)
}

// UndoWorkflowMetadata preserves subsequent edits to unrelated workflow fields.
func (s *Service) UndoWorkflowMetadata(ctx context.Context, c *wfmodels.WorkspaceChange) error {
	var before, after workflowMetadata
	if json.Unmarshal(c.Before, &before) != nil || json.Unmarshal(c.After, &after) != nil || c.ContainerID != c.ResourceID {
		return wfmodels.ErrChangeNotFound
	}
	if err := s.AuthorizeWorkspaceScope(ctx, c.WorkspaceID, authz.ScopeWorkspaceManage); err != nil {
		return err
	}
	current, err := s.GetWorkflow(ctx, c.ResourceID)
	if err != nil {
		return err
	}
	if current.WorkspaceID != c.WorkspaceID || !after.matches(current) {
		return wfmodels.ErrChangeResourceChanged
	}
	_, err = s.UpdateWorkflow(wfmodels.WithoutJournal(ctx), current.ID, &UpdateWorkflowRequest{
		ExpectedUpdatedAt: &current.UpdatedAt, Name: before.Name, Description: before.Description, Prompt: before.Prompt, AgentProfileID: before.AgentProfileID,
	})
	if errors.Is(err, repoerrors.ErrTaskVersionConflict) {
		return wfmodels.ErrChangeResourceChanged
	}
	return err
}
