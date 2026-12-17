package service

import (
	"context"
	"github.com/kandev/kandev/internal/task/models"
)

type WorkerGitLabResolver interface {
	VerifyWorkerProject(context.Context, string, string) (bool, error)
	WorkerGitLabScope(context.Context, string, string, []string) (string, string, []string, error)
}

func (s *Service) SetWorkerGitLabResolver(r WorkerGitLabResolver) { s.workerGitLab = r }

func (s *Service) workerScope(ctx context.Context, taskID, profile string) (*models.WorkerGitLabScope, error) {
	if s.workerGitLab == nil {
		return nil, nil
	}
	task, err := s.tasks.GetTask(ctx, taskID)
	if err != nil {
		return nil, err
	}
	links, err := s.ListTaskRepositories(ctx, taskID)
	if err != nil {
		return nil, err
	}
	var urls []string
	for _, link := range links {
		repo, err := s.GetRepository(ctx, link.RepositoryID)
		if err != nil {
			return nil, err
		}
		if repo.Provider == providerGitLab {
			urls = append(urls, repo.RemoteURL)
		}
	}
	origin, revision, projects, err := s.workerGitLab.WorkerGitLabScope(ctx, task.WorkspaceID, profile, urls)
	if err != nil || origin == "" {
		return nil, err
	}
	if len(links) != len(projects) {
		return nil, ErrInvalidExecutorConfig
	}
	return &models.WorkerGitLabScope{Origin: origin, Revision: revision, Projects: projects}, nil
}
