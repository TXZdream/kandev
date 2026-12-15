package service

import (
	"context"
	"errors"

	"github.com/kandev/kandev/internal/events"
	"github.com/kandev/kandev/internal/task/models"
)

type reviewBatchStore interface {
	PublishReviewBatch(context.Context, *models.ReviewPublication, *models.TaskReviewRun, []*models.TaskReviewFinding, []models.ReviewFindingKey) error
	UndoReviewBatch(context.Context, *models.ReviewPublication) error
}

func (s *ReviewService) publishReviewBatch(ctx context.Context, p *models.ReviewPublication, run *models.TaskReviewRun, findings []*models.TaskReviewFinding) (*models.TaskReviewRun, []*models.TaskReviewFinding, error) {
	store, ok := s.repo.(reviewBatchStore)
	if !ok {
		return nil, nil, errors.New("review batch storage unavailable")
	}
	if err := store.PublishReviewBatch(ctx, p, run, findings, supersedeKeys(findings)); err != nil {
		return nil, nil, err
	}
	var removed []string
	for _, f := range p.Replaced {
		removed = append(removed, f.ID)
	}
	s.publishRun(ctx, run)
	s.publishFindings(ctx, p.TaskID, p.RunID, findings, removed)
	return run, findings, nil
}

func (s *ReviewService) UndoPublication(ctx context.Context, p *models.ReviewPublication) error {
	if err := s.authorize(ctx, p.TaskID); err != nil {
		return err
	}
	store, ok := s.repo.(reviewBatchStore)
	if !ok {
		return errors.New("review batch storage unavailable")
	}
	if err := store.UndoReviewBatch(ctx, p); err != nil {
		return err
	}
	data := map[string]any{rvFieldTaskID: p.TaskID}
	if snapshot, err := s.GetTaskReview(ctx, p.TaskID); err == nil {
		data["snapshot"] = snapshot
	}
	s.publishEvent(ctx, events.TaskReviewCleared, data)
	return nil
}

func (s *ReviewService) RunTaskID(ctx context.Context, id string) (string, error) {
	run, err := s.repo.GetTaskReviewRun(ctx, id)
	if err != nil {
		return "", err
	}
	return run.TaskID, nil
}

func (s *ReviewService) FindingTaskID(ctx context.Context, id string) (string, error) {
	f, err := s.repo.GetTaskReviewFinding(ctx, id)
	if err != nil {
		return "", err
	}
	return f.TaskID, nil
}
