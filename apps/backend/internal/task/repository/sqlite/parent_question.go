package sqlite

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/kandev/kandev/internal/task/models"
)

const parentAnswerTime = "parent_question_answered_at"

// TransitionParentQuestionWithConversationReceipt claims an answer or releases
// the exact claim when delivery fails. A competing answer returns no receipt.
func (r *Repository) TransitionParentQuestionWithConversationReceipt(ctx context.Context, expected *models.Message, answer *string) (*models.Message, *models.ConversationMutationReceipt, error) {
	tx, base, err := r.beginConversationMutation(ctx, expected.TaskSessionID)
	if err != nil {
		return nil, nil, err
	}
	defer func() { _ = tx.Rollback() }()
	current, err := r.readConversationMessageTx(ctx, tx, expected.ID)
	if err != nil {
		return nil, nil, err
	}
	parent, err := parentQuestionOwner(expected, current)
	if err != nil {
		return nil, nil, err
	}
	if answer != nil && current.Metadata[models.MetaKeyParentQuestionStatus] == clarificationStatusAnswered {
		return current, nil, nil
	}
	if err := applyParentAnswer(current, expected, answer); err != nil {
		return nil, nil, err
	}
	data, err := json.Marshal(current.Metadata)
	if err != nil {
		return nil, nil, err
	}
	nextInput := 0
	if current.RequestsInput {
		nextInput = 1
	}
	// Recheck the task relationship at the claim. A failed delivery can
	// release its own answer even if the child has since been reparented.
	err = tx.QueryRowContext(ctx, tx.Rebind(`
		UPDATE task_session_messages
		SET metadata = ?, requests_input = ?, updated_at = ?
		WHERE id = ? AND task_id = ? AND task_session_id = ? AND updated_at = ? AND requests_input = ?
		  AND (? = 1 OR EXISTS (SELECT 1 FROM tasks WHERE id = ? AND parent_id = ?))
		RETURNING updated_at
	`), string(data), nextInput, r.nowUTC(), current.ID, current.TaskID, current.TaskSessionID,
		current.UpdatedAt, 1-nextInput, nextInput, current.TaskID, parent).Scan(&current.UpdatedAt)
	if err != nil {
		return nil, nil, err
	}
	receipt := &models.ConversationMutationReceipt{}
	if err := r.populateConversationMessageReceipt(ctx, tx, receipt, base, current, models.ConversationMutationUpsert); err != nil {
		return nil, nil, err
	}
	if err := r.finishConversationMutation(tx); err != nil {
		return nil, nil, err
	}
	return current, receipt, nil
}

func parentQuestionOwner(expected, current *models.Message) (string, error) {
	parent, _ := current.Metadata[models.MetaKeyParentQuestionParentID].(string)
	if current.TaskSessionID != expected.TaskSessionID || current.TaskID != expected.TaskID || current.Type != models.MessageTypeClarificationRequest ||
		current.Metadata[models.MetaKeyParentQuestion] != true || current.Metadata[models.MetaKeyParentQuestionChildID] != current.TaskID ||
		current.Metadata[models.MetaKeyParentQuestionID] != current.ID || parent == "" || parent != expected.Metadata[models.MetaKeyParentQuestionParentID] {
		return "", errors.New("parent question ownership changed")
	}
	return parent, nil
}

func applyParentAnswer(current, expected *models.Message, answer *string) error {
	m := current.Metadata
	if !current.UpdatedAt.Equal(expected.UpdatedAt) {
		return errors.New("parent question changed")
	}
	if answer != nil {
		if !current.RequestsInput || m[models.MetaKeyParentQuestionStatus] != clarificationStatusPending {
			return errors.New("parent question is no longer pending")
		}
		current.RequestsInput = false
		m["status"] = clarificationStatusAnswered
		m[models.MetaKeyParentQuestionStatus] = clarificationStatusAnswered
		m[models.MetaKeyParentQuestionResponse] = *answer
		m[parentAnswerTime] = time.Now().UTC().Format(time.RFC3339Nano)
		return nil
	}
	stamp, _ := expected.Metadata[parentAnswerTime].(string)
	if current.RequestsInput || m[models.MetaKeyParentQuestionStatus] != clarificationStatusAnswered || stamp == "" || stamp != m[parentAnswerTime] {
		return errors.New("parent answer is no longer current")
	}
	current.RequestsInput = true
	m["status"] = clarificationStatusPending
	m[models.MetaKeyParentQuestionStatus] = clarificationStatusPending
	delete(m, models.MetaKeyParentQuestionResponse)
	delete(m, parentAnswerTime)
	return nil
}
