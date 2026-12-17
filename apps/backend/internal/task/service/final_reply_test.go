package service

import (
	"testing"

	"github.com/kandev/kandev/internal/task/models"
)

func TestFinalReplyRequiresAnAnswerAfterTools(t *testing.T) {
	turn := &models.Turn{ID: "turn", TaskSessionID: "session", TaskID: "task"}
	message := func(id string, kind models.MessageType) *models.Message {
		return &models.Message{ID: id, TurnID: turn.ID, TaskSessionID: turn.TaskSessionID, TaskID: turn.TaskID, AuthorType: models.MessageAuthorAgent, Type: kind, Content: "text"}
	}
	rows := []*models.Message{message("preface", models.MessageTypeMessage), message("tool", models.MessageTypeToolCall)}
	if id := finalReplyID(turn, rows); id != "" {
		t.Fatalf("tool-only ending marked %q", id)
	}
	answer := message("answer", models.MessageTypeMessage)
	rows = append(rows, answer)
	if id := finalReplyID(turn, rows); id != answer.ID {
		t.Fatalf("wrong delivered answer %q", id)
	}
	answer.RequestsInput = true
	if id := finalReplyID(turn, rows); id != "" {
		t.Fatalf("pending question marked %q", id)
	}
}
