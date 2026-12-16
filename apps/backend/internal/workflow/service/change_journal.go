package service

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"go.uber.org/zap"

	"github.com/kandev/kandev/internal/auth/authn"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"

	"github.com/kandev/kandev/internal/events"
	"github.com/kandev/kandev/internal/events/bus"
	"github.com/kandev/kandev/internal/workflow/models"
	"github.com/kandev/kandev/internal/workflow/signalmetrics"
)

const changeEventSource = "workflow-change-journal"

// SetChangeEventBus wires the bus that announces applied and undone changes.
func (s *Service) SetChangeEventBus(eventBus bus.EventBus) {
	s.changeEvents = eventBus
	if eventBus == nil {
		return
	}
	for _, subject := range []string{events.WorkspaceChangeEffective, events.WorkspaceChangeApplyFailed} {
		if _, err := eventBus.Subscribe(subject, s.observeChangeApplication); err != nil {
			s.logger.Error("failed to observe workspace change results", zap.Error(err))
		}
	}
}

type liveApplication struct {
	started     time.Time
	workspaceID string
	failed      bool
}

func (s *Service) observeChangeApplication(ctx context.Context, event *bus.Event) error {
	data, _ := event.Data.(map[string]interface{})
	id, _ := data["change_id"].(string)
	workspace, _ := data["workspace_id"].(string)
	value, ok := s.changeApplications.Load(id)
	if !ok {
		return nil
	}
	state := value.(liveApplication)
	if state.workspaceID != workspace {
		return nil
	}
	if event.Type == events.WorkspaceChangeApplyFailed {
		state.failed = true
		s.changeApplications.CompareAndSwap(id, value, state)
		return nil
	}
	if err := s.repo.MarkChangeEffective(ctx, workspace, id); err != nil {
		s.logger.Error("failed to record change acknowledgement", zap.String("change_id", id), zap.Error(err))
		return err
	}
	if _, present := s.changeApplications.LoadAndDelete(id); present {
		signalmetrics.ObserveRefresh(state.started)
	}
	return nil
}

func (s *Service) addApplicationState(change *models.WorkspaceChange) {
	if change == nil || change.ApplyEffective || change.Status != models.ChangeStatusApplied {
		return
	}
	if value, ok := s.changeApplications.Load(change.ID); ok {
		state := value.(liveApplication)
		change.Applying = !state.failed
		change.ApplyFailed = state.failed
	}
}

// publishChange announces a change to its workspace. The payload carries
// workspace_id at the top level, which the gateway uses to scope delivery.
func (s *Service) publishChange(ctx context.Context, eventType string, change *models.WorkspaceChange) {
	if change == nil {
		return
	}
	signalmetrics.RecordChange(change, string(change.Status))
	if s.changeEvents == nil {
		return
	}
	data := map[string]interface{}{"workspace_id": change.WorkspaceID, "change": change}
	if err := s.changeEvents.Publish(ctx, eventType, bus.NewEvent(eventType, changeEventSource, data)); err != nil {
		s.logger.Warn("failed to publish workspace change event", zap.String("event", eventType), zap.Error(err))
	}
}

// maxChangeListLimit bounds one page of the workspace change history.
const maxChangeListLimit = 200

// RecordChange appends a journaled change. The mutation it describes has
// already committed, so a failed record is logged and leaves the change
// without undo rather than failing the caller.
func (s *Service) RecordChange(ctx context.Context, change *models.WorkspaceChange) bool {
	if err := s.repo.InsertChange(ctx, change); err != nil {
		s.logger.Warn("failed to record workspace change",
			zap.String("kind", string(change.Kind)), zap.String("resource_id", change.ResourceID), zap.Error(err))
		return false
	}
	change.Applying = change.Kind == models.ChangeKindStepUpdate &&
		models.StepSessionSettingsChanged(change.Before, change.After)
	if change.Applying && s.changeEvents != nil {
		s.changeApplications.Store(change.ID, liveApplication{workspaceID: change.WorkspaceID, started: time.Now()})
	}
	s.publishChange(ctx, events.WorkspaceChangeApplied, change)
	return true
}

// ChangeInverse applies the inverse of a change kind owned outside the
// workflow store. It returns models.ErrChangeResourceChanged when the
// resource no longer matches the change.
type ChangeInverse func(ctx context.Context, change *models.WorkspaceChange) error

// RegisterChangeInverse lets the service that owns a resource undo its
// journaled changes. Registration happens during startup wiring.
func (s *Service) RegisterChangeInverse(kind models.ChangeKind, inverse ChangeInverse) {
	if s.changeInverses == nil {
		s.changeInverses = map[models.ChangeKind]ChangeInverse{}
	}
	s.changeInverses[kind] = inverse
}

// ChangeInverse returns the registered inverse for a kind, or nil.
func (s *Service) ChangeInverse(kind models.ChangeKind) ChangeInverse {
	return s.changeInverses[kind]
}

// RecordResourceChange journals a mutation with the caller's identity and,
// for MCP callers, the conversation that produced it. It returns nil when
// the journal is disabled or the record failed.
func (s *Service) RecordResourceChange(ctx context.Context, rc models.ResourceChange) *models.WorkspaceChange {
	change := newResourceChange(ctx, rc)
	if change == nil || !s.RecordChange(ctx, change) {
		return nil
	}
	return change
}

// InsertResourceChangeTx stages a receipt for publication only after commit.
func (s *Service) InsertResourceChangeTx(ctx context.Context, tx *sqlx.Tx, rc models.ResourceChange) (func(), error) {
	change := newResourceChange(ctx, rc)
	if change == nil {
		return nil, errors.New("cannot prepare workspace change")
	}
	if err := s.repo.InsertChangeTx(ctx, tx, change); err != nil {
		return nil, err
	}
	return func() { s.publishChange(ctx, events.WorkspaceChangeApplied, change) }, nil
}

func newResourceChange(ctx context.Context, rc models.ResourceChange) *models.WorkspaceChange {
	if models.JournalDisabled(ctx) {
		return nil
	}
	beforeJSON, beforeErr := json.Marshal(rc.Before)
	afterJSON, afterErr := json.Marshal(rc.After)
	if beforeErr != nil || afterErr != nil {
		return nil
	}
	change := &models.WorkspaceChange{
		ID: uuid.New().String(), WorkspaceID: rc.WorkspaceID, Source: models.ChangeSourceUser,
		SessionID: rc.SessionID, Kind: rc.Kind, ContainerID: rc.ContainerID, ResourceID: rc.ResourceID,
		Before: beforeJSON, After: afterJSON, CreatedAt: time.Now().UTC(),
	}
	if identity, ok := authn.IdentityFromContext(ctx); ok {
		change.ActorUserID = identity.UserID
	}
	if principal, ok := mcpscope.PrincipalFromContext(ctx); ok {
		change.Source = models.ChangeSourceAssistant
		change.SessionID, change.TaskID = principal.CallerSessionID, principal.CallerTaskID
	}
	return change
}

// GetChange reads a change visible to the caller.
func (s *Service) GetChange(ctx context.Context, id string) (*models.WorkspaceChange, error) {
	change, err := s.repo.GetChange(ctx, id)
	if err != nil {
		return nil, err
	}
	if err := s.AuthorizeWorkspace(ctx, change.WorkspaceID); err != nil {
		return nil, models.ErrChangeNotFound
	}
	s.addApplicationState(change)
	return change, nil
}

// ListChanges returns a workspace's newest changes first.
func (s *Service) ListChanges(ctx context.Context, workspaceID string, opts models.ChangeListOptions) ([]*models.WorkspaceChange, error) {
	if err := s.AuthorizeWorkspace(ctx, workspaceID); err != nil {
		return nil, err
	}
	if opts.SessionID != "" && s.sessionAccessChecker != nil {
		if err := s.sessionAccessChecker(ctx, opts.SessionID); err != nil {
			return nil, ErrNotVisible
		}
	}
	if opts.Limit <= 0 || opts.Limit > maxChangeListLimit {
		opts.Limit = maxChangeListLimit
	}
	changes, err := s.repo.ListChanges(ctx, workspaceID, opts)
	for _, change := range changes {
		s.addApplicationState(change)
	}
	return changes, err
}

// LatestChangeAfter names the newest change that touched the same resource
// after the given change.
func (s *Service) LatestChangeAfter(ctx context.Context, change *models.WorkspaceChange) (*models.WorkspaceChange, error) {
	return s.repo.LatestChangeAfter(ctx, change.ResourceID, change.ID)
}

// MarkChangeUndone records a completed undo exactly once and returns the
// undone change.
func (s *Service) MarkChangeUndone(ctx context.Context, id string) (*models.WorkspaceChange, error) {
	marked, err := s.repo.MarkChangeUndone(ctx, id, time.Now().UTC())
	if err != nil {
		return nil, err
	}
	if !marked {
		return nil, models.ErrChangeNotUndoable
	}
	change, err := s.repo.GetChange(ctx, id)
	if err != nil {
		return nil, err
	}
	s.changeApplications.Delete(id)
	s.publishChange(ctx, events.WorkspaceChangeUndone, change)
	return change, nil
}

// ListHistory combines change receipts and confirmed actions for one workspace.
func (s *Service) ListHistory(ctx context.Context, workspaceID, before string, limit int) (*models.HistoryPage, error) {
	if err := s.AuthorizeWorkspace(ctx, workspaceID); err != nil {
		return nil, err
	}
	if limit <= 0 || limit > maxChangeListLimit {
		limit = 50
	}
	page, err := s.repo.ListHistory(ctx, workspaceID, before, limit)
	if page != nil {
		for _, entry := range page.Entries {
			s.addApplicationState(entry.Change)
		}
	}
	return page, err
}

// UndoStepCreation preserves references that were added after the step was created.
func (s *Service) UndoStepCreation(ctx context.Context, step *models.WorkflowStep, previousStartID string) error {
	if err := s.EnsureWorkflowMutable(ctx, step.WorkflowID); err != nil {
		return err
	}
	if err := s.authorizeExecutorMutation(ctx, step.WorkflowID); err != nil {
		return err
	}
	return s.repo.UndoStepCreation(ctx, step, previousStartID)
}
