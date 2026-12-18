package service

import (
	"context"

	"go.uber.org/zap"

	"github.com/kandev/kandev/internal/auth/authn"
	"github.com/kandev/kandev/internal/steptelemetry"
	"github.com/kandev/kandev/internal/task/models"
)

// SetColumnEntry connects the committed human move path to automation admission.
func (s *Service) SetColumnEntry(fn func(context.Context, string, string, string, int64) error) {
	s.columnEntry = fn
}

func (s *Service) dispatchColumnEntry(ctx context.Context, task *models.Task) {
	a := steptelemetry.FromContext(ctx)
	if s.columnEntry == nil || task.WorkflowStepTransitionID <= 0 || a.ActorKind != steptelemetry.ActorHuman ||
		(a.Trigger != steptelemetry.TriggerManualMove && a.Trigger != steptelemetry.TriggerBulkMove) {
		return
	}
	identity, ok := authn.IdentityFromContext(ctx)
	if !ok || identity.UserID != a.ActorID {
		return
	}
	if err := s.columnEntry(ctx, task.WorkspaceID, task.WorkflowStepID, task.ID, task.WorkflowStepTransitionID); err != nil {
		s.logger.Warn("column automation admission failed", zap.String("task_id", task.ID), zap.Int64("entry_id", task.WorkflowStepTransitionID), zap.Error(err))
	}
}
