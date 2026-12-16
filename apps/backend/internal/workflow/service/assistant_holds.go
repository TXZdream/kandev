package service

import (
	"context"
	"time"

	"go.uber.org/zap"

	"github.com/kandev/kandev/internal/events"
	"github.com/kandev/kandev/internal/events/bus"
	"github.com/kandev/kandev/internal/workflow/models"
)

const holdEventSource = "assistant-holds"

func (s *Service) publishHold(ctx context.Context, eventType string, hold *models.AssistantHold) {
	if s.changeEvents == nil || hold == nil {
		return
	}
	data := map[string]interface{}{"workspace_id": hold.WorkspaceID, "hold": hold}
	if err := s.changeEvents.Publish(ctx, eventType, bus.NewEvent(eventType, holdEventSource, data)); err != nil {
		s.logger.Warn("failed to publish assistant hold event", zap.String("event", eventType), zap.Error(err))
	}
}

// CreateHold stores an irreversible action until the user resolves it.
func (s *Service) CreateHold(ctx context.Context, hold *models.AssistantHold) error {
	if err := s.repo.InsertHold(ctx, hold); err != nil {
		return err
	}
	s.publishHold(ctx, events.AssistantHoldCreated, hold)
	return nil
}

// GetHold reads a hold visible to the caller.
func (s *Service) GetHold(ctx context.Context, id string) (*models.AssistantHold, error) {
	hold, err := s.repo.GetHold(ctx, id)
	if err != nil {
		return nil, err
	}
	if err := s.AuthorizeWorkspace(ctx, hold.WorkspaceID); err != nil {
		return nil, models.ErrHoldNotFound
	}
	return hold, nil
}

// ListHolds returns a workspace's holds newest first, optionally filtered by
// status.
func (s *Service) ListHolds(ctx context.Context, workspaceID string, status models.HoldStatus, limit int) ([]*models.AssistantHold, error) {
	if err := s.AuthorizeWorkspace(ctx, workspaceID); err != nil {
		return nil, err
	}
	if limit <= 0 || limit > maxChangeListLimit {
		limit = maxChangeListLimit
	}
	return s.repo.ListHolds(ctx, workspaceID, status, limit)
}

// TransitionHold applies one status transition at most once. It returns the
// stored hold and whether this call made the transition.
func (s *Service) TransitionHold(ctx context.Context, id string, from, to models.HoldStatus, resolvedBy, errText string) (*models.AssistantHold, bool, error) {
	moved, err := s.repo.TransitionHold(ctx, id, from, to, resolvedBy, errText, time.Now().UTC())
	if err != nil {
		return nil, false, err
	}
	if moved {
		// A committed transition must be read back even if the caller disconnects.
		ctx = context.WithoutCancel(ctx)
	}
	hold, err := s.repo.GetHold(ctx, id)
	if err != nil {
		return nil, false, err
	}
	if moved {
		s.publishHold(ctx, events.AssistantHoldUpdated, hold)
	}
	return hold, moved, nil
}

// HoldResolver executes or discards held assistant actions. The MCP handler
// layer implements it because execution re-enters the guarded tool dispatch.
type HoldResolver interface {
	ConfirmHold(ctx context.Context, workspaceID, holdID string) (*models.AssistantHold, error)
	CancelHold(ctx context.Context, workspaceID, holdID string) (*models.AssistantHold, error)
}

// SetHoldResolver wires the hold executor.
func (s *Service) SetHoldResolver(resolver HoldResolver) {
	s.holdResolver = resolver
}

// ResolveHold confirms or cancels a hold through the wired resolver.
func (s *Service) ResolveHold(ctx context.Context, workspaceID, holdID string, confirm bool) (*models.AssistantHold, error) {
	if s.holdResolver == nil {
		return nil, models.ErrHoldNotFound
	}
	if confirm {
		return s.holdResolver.ConfirmHold(ctx, workspaceID, holdID)
	}
	return s.holdResolver.CancelHold(ctx, workspaceID, holdID)
}
