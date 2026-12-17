package backendapp

import (
	"context"
	"github.com/kandev/kandev/internal/gitlab"
	"github.com/kandev/kandev/internal/plugins"
	taskservice "github.com/kandev/kandev/internal/task/service"
	sdk "github.com/kdlbs/kandev/pluginsdk"
)

func bindWorkerGitLab(svc *gitlab.Service, tasks *taskservice.Service, registry *plugins.Service) {
	tasks.SetWorkerGitLabResolver(svc)
	svc.SetWorkerConnector(func(ctx context.Context, id string, q *sdk.WorkerGitLabRequest) (*sdk.WorkerGitLabResponse, error) {
		profile, e := tasks.GetExecutorProfile(ctx, id)
		if e != nil || profile == nil {
			return nil, gitlab.ErrInvalidConfig
		}
		executor, e := tasks.GetExecutor(ctx, profile.ExecutorID)
		if e != nil || executor == nil || executor.Provider == nil || !executor.Provider.Available || executor.Provider.Identity != "plugin:kandev-plugin-worker:worker" {
			return nil, gitlab.ErrInvalidConfig
		}
		device := profile.Config["worker_id"]
		installation := executor.Provider.InstallationID
		if device == "" || q.Device != "" && q.Device != device || q.Installation != "" && q.Installation != installation {
			return nil, gitlab.ErrInvalidConfig
		}
		q.Installation = installation
		q.Device = device
		return registry.WorkerGitLab(ctx, q)
	})
}
