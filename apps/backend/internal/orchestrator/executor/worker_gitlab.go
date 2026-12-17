package executor

import "context"

type workerGitLabResolver interface {
	WorkerGitLabScope(context.Context, string, string, []string) (string, string, []string, error)
}

func (e *Executor) checkWorkerGitLab(ctx context.Context, req *LaunchAgentRequest, profile string, primary *repoInfo, repos []*repoInfo) error {
	resolver, ok := e.gitlabCredentials.(workerGitLabResolver)
	if !ok {
		return nil
	}
	var urls []string
	for _, info := range append([]*repoInfo{primary}, repos...) {
		if info != nil && info.Repository != nil && info.Repository.Provider == "gitlab" {
			urls = append(urls, info.Repository.RemoteURL)
		}
	}
	host, _, _, err := resolver.WorkerGitLabScope(ctx, req.WorkspaceID, profile, urls)
	if err != nil {
		return err
	}
	if host != "" {
		req.Env[envGitLabHost] = host
		req.Env[envKandevGitLabHost] = host
		req.Env[envGitLabToken] = ""
		removeGitLabCredentialHelpers(req.Env)
	}
	return nil
}
