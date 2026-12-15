package service

import (
	"context"
	"encoding/json"
	"errors"
	"strings"

	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/user/models"
	"github.com/kandev/kandev/internal/user/store"
	wf "github.com/kandev/kandev/internal/workflow/models"
)

type preferenceJournal interface {
	RecordResourceChange(context.Context, wf.ResourceChange) *wf.WorkspaceChange
}

func (s *Service) SetPreferenceJournal(j preferenceJournal) { s.preferenceJournal = j }

type preferenceWriter func(context.Context, *models.UserSettings, *models.UserSettings, *models.TaskCreateLastUsed) (*models.UserSettings, error)

func (s *Service) saveSettings(ctx context.Context, prior, next *models.UserSettings, patch *models.TaskCreateLastUsed) (*models.UserSettings, error) {
	return s.repo.UpsertUserSettingsPreservingTaskCreateLastUsed(ctx, next, patch, prior.Revision)
}

type preferenceReceipt struct {
	EditID string `json:"edit_id"`
}

func (s *Service) savePreferencePatch(ctx context.Context, prior, next *models.UserSettings, patch *models.TaskCreateLastUsed) (*models.UserSettings, error) {
	p, ok := mcpscope.PrincipalFromContext(ctx)
	if !ok || wf.JournalDisabled(ctx) {
		return s.saveSettings(ctx, prior, next, patch)
	}
	edits, ok := s.repo.(store.PreferenceEdits)
	if !ok || s.preferenceJournal == nil || p.WorkspaceID == "" || prior.UserID != s.settingsUserID(ctx) {
		return nil, errors.New("personal settings journal unavailable")
	}
	updated, token, err := edits.SavePreferenceEdit(ctx, p.WorkspaceID, prior, next, patch)
	if err != nil {
		return nil, err
	}
	if token != "" {
		s.preferenceJournal.RecordResourceChange(ctx, wf.ResourceChange{
			WorkspaceID: p.WorkspaceID, ContainerID: p.WorkspaceID, ResourceID: "preferences:" + prior.UserID,
			Kind: wf.ChangeKindPreferences, Before: struct{}{}, After: preferenceReceipt{EditID: token},
		})
	}
	return updated, nil
}

// An undo must resolve to the account that owns the inverse, including local single-user mode.
func (s *Service) UndoPreferences(ctx context.Context, c *wf.WorkspaceChange) error {
	user := s.settingsUserID(ctx)
	var receipt preferenceReceipt
	edits, ok := s.repo.(store.PreferenceEdits)
	if !ok || c.ContainerID != c.WorkspaceID || c.ResourceID != "preferences:"+user || json.Unmarshal(c.After, &receipt) != nil || receipt.EditID == "" {
		return wf.ErrChangeNotFound
	}
	restored, err := edits.UndoPreferenceEdit(ctx, user, c.WorkspaceID, receipt.EditID)
	switch {
	case errors.Is(err, store.ErrUserSettingsRevisionConflict):
		return wf.ErrChangeResourceChanged
	case errors.Is(err, store.ErrPreferenceEditNotFound):
		return wf.ErrChangeNotFound
	case err != nil:
		return err
	}
	s.publishUserSettingsEvent(ctx, restored)
	return nil
}

func validatePreferenceWorkspace(ctx context.Context, req *UpdateUserSettingsRequest) error {
	p, ok := mcpscope.PrincipalFromContext(ctx)
	if !ok {
		return nil
	}
	if req.SidebarLayoutState != nil && strings.TrimSpace(req.SidebarLayoutState.WorkspaceID) != p.WorkspaceID {
		return ErrValidation
	}
	if req.SidebarViewState != nil && strings.TrimSpace(req.SidebarViewState.WorkspaceID) != p.WorkspaceID {
		return ErrValidation
	}
	return nil
}
