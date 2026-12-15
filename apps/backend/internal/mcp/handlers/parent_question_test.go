package handlers

import (
	"context"
	"encoding/json"
	"testing"
	"time"

	"github.com/kandev/kandev/internal/orchestrator"
	promptservice "github.com/kandev/kandev/internal/prompts/service"
	"github.com/kandev/kandev/internal/task/models"
	"github.com/kandev/kandev/internal/task/service"
	v1 "github.com/kandev/kandev/pkg/api/v1"
	ws "github.com/kandev/kandev/pkg/websocket"
	"github.com/stretchr/testify/require"
)

type parentQuestionPausePolicyRecorder struct {
	recordingClarificationInputPauser
	options []orchestrator.ClarificationPauseOptions
}

func (p *parentQuestionPausePolicyRecorder) PauseForClarificationInputWithOptions(
	_ context.Context,
	_ string,
	options orchestrator.ClarificationPauseOptions,
) (int, error) {
	p.options = append(p.options, options)
	return p.count, p.err
}

func seedParentQuestionScenario(t *testing.T, svc *service.Service, repo seedRepo) (*models.Task, *models.Task, *models.TaskSession, *models.TaskSession) {
	t.Helper()
	ctx := context.Background()
	require.NoError(t, repo.CreateWorkspace(ctx, &models.Workspace{ID: "ws-parent-question", Name: "Parent questions"}))
	require.NoError(t, repo.CreateWorkflow(ctx, &models.Workflow{ID: "wf-parent-question", WorkspaceID: "ws-parent-question", Name: "Board"}))
	parentResult, err := svc.CreateTask(ctx, &service.CreateTaskRequest{
		WorkspaceID: "ws-parent-question",
		WorkflowID:  "wf-parent-question",
		Title:       "Parent task",
	})
	require.NoError(t, err)
	parent := parentResult.Task
	childResult, err := svc.CreateTask(ctx, &service.CreateTaskRequest{
		WorkspaceID: "ws-parent-question",
		WorkflowID:  "wf-parent-question",
		ParentID:    parent.ID,
		Title:       "Autopilot child",
		Autopilot:   true,
	})
	require.NoError(t, err)
	child := childResult.Task
	parentSession := &models.TaskSession{ID: "parent-question-parent-session", TaskID: parent.ID, IsPrimary: true, State: models.TaskSessionStateRunning}
	childSession := &models.TaskSession{ID: "parent-question-child-session", TaskID: child.ID, IsPrimary: true, State: models.TaskSessionStateRunning}
	require.NoError(t, repo.CreateTaskSession(ctx, parentSession))
	require.NoError(t, repo.CreateTaskSession(ctx, childSession))
	return parent, child, parentSession, childSession
}

func parentQuestionMessage(t *testing.T, taskID, sessionID string) *ws.Message {
	t.Helper()
	return makeWSMessage(t, ws.ActionMCPAskParentQuestion, map[string]interface{}{
		"task_id":    taskID,
		"session_id": sessionID,
		"questions": []map[string]interface{}{{
			"id":     "database",
			"prompt": "Which database should I use?",
			"options": []map[string]interface{}{
				{"label": "SQLite", "description": "Use the embedded database"},
				{"label": "Postgres", "description": "Use the hosted database"},
			},
		}},
		"context": "The migration needs a database choice.",
	})
}

func TestHandleAskParentQuestion_PersistsRoutesAndPauses(t *testing.T) {
	svc, repo := newTestTaskService(t)
	parent, child, parentSession, childSession := seedParentQuestionScenario(t, svc, repo)
	h, orch := newMessageTaskHandler(t, svc, repo)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	pauser := &recordingClarificationInputPauser{
		before: func() {
			// The parent must not receive a reply route until the child's pause
			// has completed. Otherwise message_task can resume a still-cancelling
			// turn and lose the answer in a lifecycle race.
			status := orch.queue.GetStatus(context.Background(), parentSession.ID)
			require.Empty(t, status.Entries)
			// The real pause cancels the MCP turn context. Parent delivery must
			// survive that cancellation because it happens after the pause.
			cancel()
		},
	}
	h.inputPauser = pauser

	resp, err := h.handleAskParentQuestion(ctx, parentQuestionMessage(t, child.ID, childSession.ID))
	require.NoError(t, err)
	require.Equal(t, ws.MessageTypeResponse, resp.Type)

	var payload map[string]interface{}
	require.NoError(t, json.Unmarshal(resp.Payload, &payload))
	questionID, ok := payload["question_id"].(string)
	require.True(t, ok)
	require.Equal(t, "waiting_for_parent", payload["status"])
	require.Equal(t, parent.ID, payload["parent_task_id"])
	require.Equal(t, []string{childSession.ID}, pauser.sessions)

	question, err := svc.GetMessage(context.Background(), questionID)
	require.NoError(t, err)
	require.Equal(t, models.MessageTypeClarificationRequest, question.Type)
	require.True(t, question.RequestsInput)
	require.Equal(t, true, question.Metadata[models.MetaKeyParentQuestion])
	require.Equal(t, "pending", question.Metadata[models.MetaKeyParentQuestionStatus])
	require.Equal(t, parent.ID, question.Metadata[models.MetaKeyParentQuestionParentID])
	require.Equal(t, child.ID, question.Metadata[models.MetaKeyParentQuestionChildID])

	childSessionAfter, err := repo.GetTaskSession(context.Background(), childSession.ID)
	require.NoError(t, err)
	require.Equal(t, models.TaskSessionStateWaitingForInput, childSessionAfter.State)
	childTaskAfter, err := svc.GetTask(context.Background(), child.ID)
	require.NoError(t, err)
	require.Equal(t, v1.TaskStateReview, childTaskAfter.State)

	status := orch.queue.GetStatus(context.Background(), parentSession.ID)
	require.Len(t, status.Entries, 1)
	require.Equal(t, questionID, status.Entries[0].Metadata[models.MetaKeyParentQuestionID])
	require.Contains(t, status.Entries[0].Content, questionID)
	require.Contains(t, status.Entries[0].Content, "Which database should I use?")
}

func TestHandleAskParentQuestion_HoldsUnrelatedChildQueue(t *testing.T) {
	svc, repo := newTestTaskService(t)
	parent, child, _, childSession := seedParentQuestionScenario(t, svc, repo)
	h, orch := newMessageTaskHandler(t, svc, repo)
	pauser := &parentQuestionPausePolicyRecorder{}
	h.inputPauser = pauser
	_, err := orch.queue.QueueMessageWithMetadata(
		context.Background(), childSession.ID, child.ID, "unrelated child prompt", "", "user-1", false, nil, nil,
	)
	require.NoError(t, err)

	resp, err := h.handleAskParentQuestion(context.Background(), parentQuestionMessage(t, child.ID, childSession.ID))
	require.NoError(t, err)
	require.Equal(t, ws.MessageTypeResponse, resp.Type)
	require.Len(t, pauser.options, 1)
	require.False(t, pauser.options[0].DrainQueuedMessages)
	require.Len(t, orch.queue.GetStatus(context.Background(), childSession.ID).Entries, 1)

	childAfter, err := repo.GetTaskSession(context.Background(), childSession.ID)
	require.NoError(t, err)
	require.Equal(t, models.TaskSessionStateWaitingForInput, childAfter.State)
	questionID := responseField(t, resp, "question_id")
	question, err := svc.GetMessage(context.Background(), questionID)
	require.NoError(t, err)
	require.Equal(t, models.MessageTypeClarificationRequest, question.Type)
	require.Equal(t, "pending", question.Metadata[models.MetaKeyParentQuestionStatus])
	_ = parent
}

func responseField(t *testing.T, response *ws.Message, field string) string {
	t.Helper()
	var payload map[string]interface{}
	require.NoError(t, json.Unmarshal(response.Payload, &payload))
	value, ok := payload[field].(string)
	require.True(t, ok)
	return value
}

func TestHandleMessageTask_AnswersParentQuestionIdempotently(t *testing.T) {
	svc, repo := newTestTaskService(t)
	parent, child, _, childSession := seedParentQuestionScenario(t, svc, repo)
	h, orch := newMessageTaskHandler(t, svc, repo)
	h.inputPauser = &recordingClarificationInputPauser{}

	questionResp, err := h.handleAskParentQuestion(context.Background(), parentQuestionMessage(t, child.ID, childSession.ID))
	require.NoError(t, err)
	var questionPayload map[string]interface{}
	require.NoError(t, json.Unmarshal(questionResp.Payload, &questionPayload))
	questionID := questionPayload["question_id"].(string)

	answer := senderPayload(child.ID, "Use Postgres.", parent.ID)
	answer["reply_to_question_id"] = questionID
	orch.startCreatedErr = context.Canceled
	failed, err := h.handleMessageTask(t.Context(), makeWSMessage(t, ws.ActionMCPMessageTask, answer))
	require.NoError(t, err)
	assertWSError(t, failed, ws.ErrorCodeInternalError)
	pending, err := svc.GetMessage(t.Context(), questionID)
	require.NoError(t, err)
	require.True(t, pending.RequestsInput)
	require.Equal(t, parentQuestionStatusPending, pending.Metadata[models.MetaKeyParentQuestionStatus])
	require.NotContains(t, pending.Metadata, models.MetaKeyParentQuestionResponse)
	orch.startCreatedErr = nil
	answerResp, err := h.handleMessageTask(context.Background(), makeWSMessage(t, ws.ActionMCPMessageTask, answer))
	require.NoError(t, err)
	require.Equal(t, ws.MessageTypeResponse, answerResp.Type)

	question, err := svc.GetMessage(context.Background(), questionID)
	require.NoError(t, err)
	require.Equal(t, "answered", question.Metadata[models.MetaKeyParentQuestionStatus])
	require.Equal(t, "Use Postgres.", question.Metadata[models.MetaKeyParentQuestionResponse])

	answerAgain, err := h.handleMessageTask(context.Background(), makeWSMessage(t, ws.ActionMCPMessageTask, answer))
	require.NoError(t, err)
	var answerAgainPayload map[string]interface{}
	require.NoError(t, json.Unmarshal(answerAgain.Payload, &answerAgainPayload))
	require.Equal(t, "already_answered", answerAgainPayload["status"])
}

func TestHandleAskParentQuestion_RejectsRootTask(t *testing.T) {
	svc, repo := newTestTaskService(t)
	parent, _, _, _ := seedParentQuestionScenario(t, svc, repo)
	rootSession := &models.TaskSession{ID: "parent-question-root-session", TaskID: parent.ID, IsPrimary: true, State: models.TaskSessionStateRunning}
	require.NoError(t, repo.CreateTaskSession(context.Background(), rootSession))
	h, _ := newMessageTaskHandler(t, svc, repo)

	resp, err := h.handleAskParentQuestion(context.Background(), parentQuestionMessage(t, parent.ID, rootSession.ID))
	require.NoError(t, err)
	assertWSError(t, resp, ws.ErrorCodeValidation)
}

func TestHandleAskParentQuestion_RejectsNonAutopilotTask(t *testing.T) {
	svc, repo := newTestTaskService(t)
	parent, _, _, _ := seedParentQuestionScenario(t, svc, repo)
	normalChildResult, err := svc.CreateTask(context.Background(), &service.CreateTaskRequest{
		WorkspaceID: "ws-parent-question",
		WorkflowID:  "wf-parent-question",
		ParentID:    parent.ID,
		Title:       "Normal child",
	})
	require.NoError(t, err)
	normalChild := normalChildResult.Task
	normalSession := &models.TaskSession{ID: "parent-question-normal-session", TaskID: normalChild.ID, IsPrimary: true, State: models.TaskSessionStateRunning}
	require.NoError(t, repo.CreateTaskSession(context.Background(), normalSession))
	h, _ := newMessageTaskHandler(t, svc, repo)

	resp, err := h.handleAskParentQuestion(context.Background(), parentQuestionMessage(t, normalChild.ID, normalSession.ID))
	require.NoError(t, err)
	assertWSError(t, resp, ws.ErrorCodeValidation)
}

func TestHandleMessageTask_RejectsParentQuestionReplyFromUnrelatedTask(t *testing.T) {
	svc, repo := newTestTaskService(t)
	parent, child, _, childSession := seedParentQuestionScenario(t, svc, repo)
	strangerResult, err := svc.CreateTask(context.Background(), &service.CreateTaskRequest{
		WorkspaceID: "ws-parent-question",
		WorkflowID:  "wf-parent-question",
		Title:       "Unrelated task",
	})
	require.NoError(t, err)
	stranger := strangerResult.Task
	strangerSession := &models.TaskSession{ID: "parent-question-stranger-session", TaskID: stranger.ID, IsPrimary: true, State: models.TaskSessionStateRunning}
	require.NoError(t, repo.CreateTaskSession(context.Background(), strangerSession))
	h, _ := newMessageTaskHandler(t, svc, repo)
	h.inputPauser = &recordingClarificationInputPauser{}

	questionResp, err := h.handleAskParentQuestion(context.Background(), parentQuestionMessage(t, child.ID, childSession.ID))
	require.NoError(t, err)
	var payload map[string]interface{}
	require.NoError(t, json.Unmarshal(questionResp.Payload, &payload))
	answer := senderPayload(child.ID, "Use SQLite.", stranger.ID)
	answer["reply_to_question_id"] = payload["question_id"]
	resp, err := h.handleMessageTask(context.Background(), makeWSMessage(t, ws.ActionMCPMessageTask, answer))
	require.NoError(t, err)
	assertWSError(t, resp, ws.ErrorCodeValidation)
	_ = parent
}

func TestHandleMessageTask_ParentQuestionFollowsAskingSession(t *testing.T) {
	ctx := t.Context()
	svc, repo := newTestTaskService(t)
	parent, child, _, primary := seedParentQuestionScenario(t, svc, repo)
	asking := &models.TaskSession{ID: "asking-session", TaskID: child.ID, State: models.TaskSessionStateRunning}
	require.NoError(t, repo.CreateTaskSession(ctx, asking))
	require.NoError(t, repo.UpsertExecutorRunning(ctx, &models.ExecutorRunning{ID: "asking-executor", SessionID: asking.ID, TaskID: child.ID, Status: "running", Resumable: true, AgentExecutionID: "asking-execution"}))
	h, orch := newMessageTaskHandler(t, svc, repo)
	h.inputPauser = &recordingClarificationInputPauser{}
	response, err := h.handleAskParentQuestion(ctx, parentQuestionMessage(t, child.ID, asking.ID))
	require.NoError(t, err)
	var question struct {
		ID string `json:"question_id"`
	}
	require.NoError(t, json.Unmarshal(response.Payload, &question))
	require.NotEmpty(t, question.ID)
	answer := senderPayload(child.ID, "Choose SQLite", parent.ID)
	answer["reply_to_question_id"] = question.ID
	answer["session_id"] = primary.ID
	send := func() *ws.Message {
		resp, err := h.handleMessageTask(ctx, makeWSMessage(t, ws.ActionMCPMessageTask, answer))
		require.NoError(t, err)
		return resp
	}
	assertWSError(t, send(), ws.ErrorCodeValidation)
	pending, err := svc.GetMessage(ctx, question.ID)
	require.NoError(t, err)
	require.Equal(t, parentQuestionStatusPending, pending.Metadata[models.MetaKeyParentQuestionStatus])
	delete(answer, "session_id")
	require.Equal(t, ws.MessageTypeResponse, send().Type)
	require.Zero(t, orch.queue.GetStatus(ctx, primary.ID).Count)
	require.Len(t, orch.promptCalls, 1)
	require.Equal(t, asking.ID, orch.promptCalls[0].sessionID)
	require.Contains(t, orch.promptCalls[0].prompt, "Choose SQLite")
}

type parentAnswerBarrier struct {
	arrived chan struct{}
	release chan struct{}
}

func (b parentAnswerBarrier) ResolvePromptReferences(ctx context.Context, _ string) ([]promptservice.PromptReferenceExpansion, error) {
	b.arrived <- struct{}{}
	select {
	case <-b.release:
		return nil, nil
	case <-ctx.Done():
		return nil, ctx.Err()
	}
}

func TestHandleMessageTask_ConcurrentParentQuestionRepliesDeliverOnce(t *testing.T) {
	ctx, cancel := context.WithTimeout(t.Context(), 10*time.Second)
	defer cancel()
	svc, repo := newTestTaskService(t)
	parent, child, _, asking := seedParentQuestionScenario(t, svc, repo)
	h, orch := newMessageTaskHandler(t, svc, repo)
	h.inputPauser = &recordingClarificationInputPauser{}
	question, err := h.handleAskParentQuestion(ctx, parentQuestionMessage(t, child.ID, asking.ID))
	require.NoError(t, err)
	var q struct {
		ID string `json:"question_id"`
	}
	require.NoError(t, json.Unmarshal(question.Payload, &q))
	require.NotEmpty(t, q.ID)
	barrier := parentAnswerBarrier{make(chan struct{}, 2), make(chan struct{})}
	h.SetPromptReferenceResolver(barrier)
	type result struct {
		response *ws.Message
		err      error
	}
	results := make(chan result, 2)
	for _, answer := range []string{"Use @SQLite", "Use @Postgres"} {
		payload := senderPayload(child.ID, answer, parent.ID)
		payload["reply_to_question_id"] = q.ID
		msg := makeWSMessage(t, ws.ActionMCPMessageTask, payload)
		go func() { resp, sendErr := h.handleMessageTask(ctx, msg); results <- result{resp, sendErr} }()
	}
	// Both sends have observed the same pending question before either claims it.
	for range 2 {
		select {
		case <-barrier.arrived:
		case <-ctx.Done():
			t.Fatal(ctx.Err())
		}
	}
	close(barrier.release)
	var statuses []string
	for range 2 {
		r := <-results
		require.NoError(t, r.err)
		require.Equal(t, ws.MessageTypeResponse, r.response.Type, string(r.response.Payload))
		var receipt struct {
			Status string `json:"status"`
		}
		require.NoError(t, json.Unmarshal(r.response.Payload, &receipt))
		statuses = append(statuses, receipt.Status)
	}
	require.Len(t, orch.startCreatedCalls, 1)
	require.ElementsMatch(t, []string{"started", "already_answered"}, statuses)
	stored, err := svc.GetMessage(ctx, q.ID)
	require.NoError(t, err)
	require.False(t, stored.RequestsInput)
	require.Contains(t, orch.startCreatedCalls[0].prompt, stored.Metadata[models.MetaKeyParentQuestionResponse])
}
