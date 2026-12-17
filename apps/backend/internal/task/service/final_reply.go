package service

import (
	"context"

	"github.com/kandev/kandev/internal/task/models"
	"github.com/kandev/kandev/internal/task/statussummary"
)

// RecordFinalReply binds successful stream delivery to its persisted answer.
// Turn closure alone also happens for cancellation, crash recovery and failures.
func (s *Service) RecordFinalReply(ctx context.Context, sessionID, turnID string) error {
	turn, err := s.turns.GetTurn(ctx, turnID)
	if err != nil || turn == nil || turn.TaskSessionID != sessionID {
		return err
	}
	if turn.Metadata[models.TurnMetaKeyErrorTerminated] == true || turn.Metadata[models.TurnMetaKeyLifecycleOnly] == true || turn.Metadata[models.TurnMetaKeyFinalReplyID] != nil {
		return nil
	}
	messages, err := s.messages.ListMessagesByTurnID(ctx, turnID)
	if err != nil {
		return err
	}
	id := finalReplyID(turn, messages)
	if id == "" {
		return nil
	}
	return s.PatchTurnMetadata(ctx, sessionID, turnID, map[string]interface{}{models.TurnMetaKeyFinalReplyID: id})
}

func finalReplyID(turn *models.Turn, messages []*models.Message) string {
	for i := len(messages) - 1; i >= 0; i-- {
		m := messages[i]
		if m == nil || m.TurnID != turn.ID || m.TaskSessionID != turn.TaskSessionID || m.TaskID != turn.TaskID {
			continue
		}
		if m.Type == models.MessageTypeStatus || m.Type == models.MessageTypeProgress {
			continue
		}
		if m.RequestsInput || !statussummary.IsUnreadQualifyingMessage(string(m.AuthorType), string(m.Type), m.Content, m.Metadata) {
			return ""
		}
		return m.ID
	}
	return ""
}
