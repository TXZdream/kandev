package plugins

import (
	"context"
	"errors"
	"github.com/kandev/kandev/internal/plugins/manifest"
	"github.com/kdlbs/kandev/pluginsdk"
)

const workerPluginID = "kandev-plugin-worker"

func (s *Service) WorkerGitLab(ctx context.Context, q *pluginsdk.WorkerGitLabRequest) (*pluginsdk.WorkerGitLabResponse, error) {
	if q == nil || q.Workspace == "" || q.Device == "" || q.Installation == "" {
		return nil, ErrExecutorProviderUnavailable
	}
	var result *pluginsdk.WorkerGitLabResponse
	err := s.withExecutorProvider(ctx, workerPluginID, "worker", func(callCtx context.Context, remote *pluginsdk.RemotePlugin, decl *manifest.ExecutorProvider) error {
		record, e := s.Get(workerPluginID)
		if e != nil || record == nil || record.InstallationID != q.Installation || decl.WorkerGitLabVersion != 1 {
			return errors.New("worker_incompatible")
		}
		result, e = remote.WorkerGitLab(callCtx, q)
		return e
	})
	return result, err
}
