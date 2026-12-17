package service

import (
	"context"
	"github.com/kandev/kandev/internal/task/models"
	"github.com/kdlbs/kandev/plugins/worker/managed"
)

const WorkerIdentity = "plugin:kandev-plugin-worker:worker"

func ManagedWorkerID(device string) string {
	return managed.ProfileID(device)
}
func managedWorker(p *models.ExecutorProfile) bool {
	return p.Config["worker_id"] != "" && p.ID == ManagedWorkerID(p.Config["worker_id"])
}
func (s *Service) checkWorkerWorkspace(ctx context.Context, taskID string, p *models.ExecutorProfile) error {
	if !managedWorker(p) {
		return nil
	}
	t, err := s.tasks.GetTask(ctx, taskID)
	if err != nil {
		return err
	}
	if !s.PrivateWorkerWorkspace(ctx, t.WorkspaceID, p.OwnerUserID) {
		return ErrInvalidExecutorConfig
	}
	return nil
}

// PrivateWorkerWorkspace includes inherited unit access as well as direct membership.
func (s *Service) PrivateWorkerWorkspace(ctx context.Context, workspace, owner string) bool {
	readers, err := s.WorkspaceReaderIDs(ctx, workspace)
	return owner != "" && err == nil && len(readers) == 1 && readers[0] == owner
}
