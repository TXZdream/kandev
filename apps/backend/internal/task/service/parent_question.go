package service

import (
	"context"
	"errors"

	"github.com/kandev/kandev/internal/events"
	"github.com/kandev/kandev/internal/task/models"
)

type parentQuestionWriter interface {
	TransitionParentQuestionWithConversationReceipt(context.Context, *models.Message, *string) (*models.Message, *models.ConversationMutationReceipt, error)
}

// TransitionParentQuestion returns the committed snapshot for a later rollback.
// A nil answer releases the caller's claim. Only the winning write emits an event.
func (s *Service) TransitionParentQuestion(ctx context.Context, question *models.Message, answer *string) (*models.Message, bool, error) {
	writer, ok := s.messages.(parentQuestionWriter)
	if !ok || question == nil {
		return nil, false, errors.New("atomic parent question updates are unavailable")
	}
	stored, receipt, err := writer.TransitionParentQuestionWithConversationReceipt(ctx, question, answer)
	if err != nil || receipt == nil {
		return stored, false, err
	}
	_ = s.publishMessageEvent(ctx, events.MessageUpdated, stored, receipt)
	return stored, true, nil
}
