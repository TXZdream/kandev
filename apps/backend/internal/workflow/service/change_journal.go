package service

import (
	"context"
	"time"

	"go.uber.org/zap"

	"github.com/kandev/kandev/internal/events"
	"github.com/kandev/kandev/internal/events/bus"
	"github.com/kandev/kandev/internal/workflow/models"
)

const changeEventSource = "workflow-change-journal"

// SetChangeEventBus wires the bus that announces applied and undone changes.
func (s *Service) SetChangeEventBus(eventBus bus.EventBus) {
	s.changeEvents = eventBus
}

// publishChange announces a change to its workspace. The payload carries
// workspace_id at the top level, which the gateway uses to scope delivery.
func (s *Service) publishChange(ctx context.Context, eventType string, change *models.WorkspaceChange) {
	if s.changeEvents == nil || change == nil {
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
	s.publishChange(ctx, events.WorkspaceChangeApplied, change)
	return true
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
	return change, nil
}

// ListChanges returns a workspace's newest changes first.
func (s *Service) ListChanges(ctx context.Context, workspaceID string, limit int) ([]*models.WorkspaceChange, error) {
	if err := s.AuthorizeWorkspace(ctx, workspaceID); err != nil {
		return nil, err
	}
	if limit <= 0 || limit > maxChangeListLimit {
		limit = maxChangeListLimit
	}
	return s.repo.ListChanges(ctx, workspaceID, limit)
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
	s.publishChange(ctx, events.WorkspaceChangeUndone, change)
	return change, nil
}
