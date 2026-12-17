package pluginsdk

import (
	"context"
	v1 "github.com/kdlbs/kandev/pluginsdk/proto/kandev/plugin/v1"
)

type WorkerGitLabRequest = v1.WorkerGitLabRequest
type WorkerGitLabResponse = v1.WorkerGitLabResponse
type WorkerGitLabProject = v1.WorkerGitLabProject

// WorkerGitLabPlugin supports scoped GitLab operations before a task exists.
type WorkerGitLabPlugin interface {
	WorkerGitLab(context.Context, *WorkerGitLabRequest) (*WorkerGitLabResponse, error)
}

func (r *RemotePlugin) WorkerGitLab(ctx context.Context, q *WorkerGitLabRequest) (*WorkerGitLabResponse, error) {
	return r.client.WorkerGitLab(ctx, q)
}
func (s *grpcPluginServer) WorkerGitLab(ctx context.Context, q *WorkerGitLabRequest) (*WorkerGitLabResponse, error) {
	p, ok := s.impl.(WorkerGitLabPlugin)
	if !ok {
		return nil, unsupportedPluginExtension("worker GitLab")
	}
	return p.WorkerGitLab(withPluginCallReference(ctx), q)
}
