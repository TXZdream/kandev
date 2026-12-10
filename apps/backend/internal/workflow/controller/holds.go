package controller

import (
	"context"

	"github.com/kandev/kandev/internal/workflow/models"
)

// ListHolds returns a workspace's held assistant actions, newest first.
func (c *Controller) ListHolds(ctx context.Context, workspaceID string, status models.HoldStatus, limit int) ([]*models.AssistantHold, error) {
	return c.svc.ListHolds(ctx, workspaceID, status, limit)
}

// ResolveHold confirms or cancels a held assistant action.
func (c *Controller) ResolveHold(ctx context.Context, workspaceID, holdID string, confirm bool) (*models.AssistantHold, error) {
	return c.svc.ResolveHold(ctx, workspaceID, holdID, confirm)
}
