package sqlite

import (
	"testing"

	"github.com/kandev/kandev/internal/task/models"
	"github.com/kandev/kandev/internal/testutil"
	"github.com/stretchr/testify/require"
)

func TestParentQuestionClaim(t *testing.T) {
	repo := newRepoForSessionTests(t)
	seedForMsgTest(t, repo, "child", "session", "turn")
	checkParentQuestionClaim(t, repo)
}

func TestPostgresParentQuestionClaim(t *testing.T) {
	db := testutil.OpenIsolatedPostgres(t, testutil.PostgresDSNFromEnv(t))
	repo, err := NewWithDB(db, db, nil)
	require.NoError(t, err)
	seedPostgresTask(t, repo, "child")
	require.NoError(t, repo.CreateTaskSession(t.Context(), &models.TaskSession{ID: "session", TaskID: "child"}))
	require.NoError(t, repo.CreateTurn(t.Context(), &models.Turn{ID: "turn", TaskSessionID: "session", TaskID: "child"}))
	db.SetMaxOpenConns(3)
	checkParentQuestionClaim(t, repo)
}

func checkParentQuestionClaim(t *testing.T, repo *Repository) {
	t.Helper()
	ctx := t.Context()
	_, err := repo.db.ExecContext(ctx, "UPDATE tasks SET parent_id='parent' WHERE id='child'")
	require.NoError(t, err)
	msg := &models.Message{ID: "question", TaskID: "child", TaskSessionID: "session", TurnID: "turn", AuthorType: models.MessageAuthorAgent, Type: models.MessageTypeClarificationRequest, RequestsInput: true, Metadata: map[string]any{
		models.MetaKeyParentQuestion: true, models.MetaKeyParentQuestionID: "question", models.MetaKeyParentQuestionParentID: "parent", models.MetaKeyParentQuestionChildID: "child", models.MetaKeyParentQuestionStatus: "pending", "status": "pending", "context": "keep this",
	}}
	require.NoError(t, repo.CreateMessage(ctx, msg))
	pending, err := repo.GetMessage(ctx, msg.ID)
	require.NoError(t, err)
	type result struct {
		stored  *models.Message
		receipt *models.ConversationMutationReceipt
		err     error
	}
	results := make(chan result, 2)
	start := make(chan struct{})
	for _, answer := range []string{"first", "second"} {
		go func() {
			<-start
			stored, receipt, claimErr := repo.TransitionParentQuestionWithConversationReceipt(ctx, pending, &answer)
			results <- result{stored, receipt, claimErr}
		}()
	}
	close(start)
	a, b := <-results, <-results
	require.NoError(t, a.err)
	require.NoError(t, b.err)
	require.NotEqual(t, a.receipt == nil, b.receipt == nil)
	require.Equal(t, a.stored.Metadata, b.stored.Metadata)
	require.False(t, a.stored.RequestsInput)
	require.Equal(t, "keep this", a.stored.Metadata["context"])
	restored, receipt, err := repo.TransitionParentQuestionWithConversationReceipt(ctx, a.stored, nil)
	require.NoError(t, err)
	require.NotNil(t, receipt)
	require.True(t, restored.RequestsInput)
	require.Equal(t, pending.Metadata, restored.Metadata)
	retry := "retry"
	_, err = repo.db.ExecContext(ctx, "UPDATE tasks SET parent_id='another' WHERE id='child'")
	require.NoError(t, err)
	_, _, err = repo.TransitionParentQuestionWithConversationReceipt(ctx, restored, &retry)
	require.Error(t, err)
	_, err = repo.db.ExecContext(ctx, "UPDATE tasks SET parent_id='parent' WHERE id='child'")
	require.NoError(t, err)
	_, receipt, err = repo.TransitionParentQuestionWithConversationReceipt(ctx, restored, &retry)
	require.NoError(t, err)
	require.NotNil(t, receipt)
	_, _, err = repo.TransitionParentQuestionWithConversationReceipt(ctx, a.stored, nil)
	require.Error(t, err)
	final, err := repo.GetMessage(ctx, msg.ID)
	require.NoError(t, err)
	require.Equal(t, retry, final.Metadata[models.MetaKeyParentQuestionResponse])
}
