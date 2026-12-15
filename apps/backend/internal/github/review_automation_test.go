package github

import (
	"context"
	"testing"

	"github.com/kandev/kandev/internal/task/contract"
	"github.com/stretchr/testify/require"
)

func TestReviewAutomationChecksPRInsideWrite(t *testing.T) {
	s := newTestStore(t)
	ctx := context.Background()
	pr := &TaskPR{TaskID: "t", RepositoryID: "r", Owner: "org", Repo: "repo", PRNumber: 42, HeadSHA: "old", State: "open"}
	require.NoError(t, s.CreateTaskPR(ctx, pr))
	enabled := true
	patch := TaskCIOptionsPatch{AutoMergeEnabled: &enabled}
	review := contract.ReviewedChange{RepositoryID: "r", Number: 42, HeadSHA: "other"}
	apply := func() error {
		approved := contract.WithReviewAutomation(ctx, contract.ReviewAutomationSnapshot{"github": {TaskID: "t", PromptHash: contract.ReviewPromptHash(nil), Reviews: []contract.ReviewedChange{review}}})
		_, err := s.UpdateTaskCIOptionsWithPRAutomation(approved, "t", patch, []*TaskPR{pr}, patch.PRAutomationPatch(), false)
		return err
	}
	require.ErrorIs(t, apply(), contract.ErrReviewChanged)
	review.HeadSHA = "old"
	require.NoError(t, apply())
	enabled = false
	require.ErrorIs(t, apply(), contract.ErrReviewChanged)
	row, err := s.GetTaskPRAutomationOptions(ctx, "t", "r", 42)
	require.NoError(t, err)
	require.True(t, row.AutoMergeEnabled)
}
