package backendapp

import (
	"github.com/kandev/kandev/internal/common/config"
	"github.com/kandev/kandev/internal/workeradmin"
)

func newWorkerAdministration(cfg *config.Config, services *Services, cleanup func(func() error)) *workeradmin.Manager {
	m := workeradmin.New(cfg.GitHubCredentialBroker.PublicBaseURL, cfg.ResolvedDataDir(), services.Plugins, services.Task, services.GitLab, cfg.Features.Auth, cfg.Features.MultiTenancy)
	cleanup(m.Close)
	return m
}
