package gitlab

import (
	"context"
	"errors"
	"strings"
)

var errPlacement = errors.New("GitLab repository requires its approved worker profile and project")

func (s *Service) WorkerGitLabScope(ctx context.Context, ws, profile string, urls []string) (string, string, []string, error) {
	if len(urls) == 0 {
		return "", "", nil, nil
	}
	cfg, err := s.GetConfigForWorkspace(ctx, ws)
	if err != nil || cfg == nil || cfg.AuthMethod != AuthMethodWorker {
		return "", "", nil, err
	}
	binding, err := cfg.Binding()
	if err != nil || binding.Profile != profile {
		return "", "", nil, errPlacement
	}
	client, err := s.newWorkerClient(cfg)
	if err != nil {
		return "", "", nil, err
	}
	projects, err := client.ListUserProjects(ctx)
	if err != nil {
		return "", "", nil, err
	}
	paths := make([]string, 0, len(urls))
	for _, raw := range urls {
		found := false
		for _, p := range projects {
			if raw == p.WebURL || raw == p.WebURL+".git" {
				paths = append(paths, p.PathWithNamespace)
				found = true
				break
			}
		}
		if !found || !strings.HasPrefix(raw, cfg.Host+"/") {
			return "", "", nil, errPlacement
		}
	}
	return cfg.Host, binding.Revision, paths, nil
}

// VerifyWorkerProject checks pasted project URLs before provider discovery.
func (s *Service) VerifyWorkerProject(ctx context.Context, ws, raw string) (bool, error) {
	cfg, err := s.GetConfigForWorkspace(ctx, ws)
	if err != nil || cfg == nil || cfg.AuthMethod != AuthMethodWorker || !strings.HasPrefix(raw, cfg.Host+"/") {
		return false, err
	}
	_, _, _, err = s.WorkerGitLabScope(ctx, ws, cfg.WorkerProfileID, []string{raw})
	return true, err
}
