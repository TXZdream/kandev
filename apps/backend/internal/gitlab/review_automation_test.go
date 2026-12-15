package gitlab

import (
	"context"
	"testing"

	"github.com/kandev/kandev/internal/task/contract"
	"github.com/stretchr/testify/require"
)

func TestReviewAutomationChecksMRInsideWrite(t *testing.T) {
	s := newTestStore(t)
	ctx := context.Background()
	seedTask(t, s, "t", "")
	mr := newTestMR("t", "r", "org/repo", 42)
	mr.HeadSHA = "old"
	require.NoError(t, s.UpsertTaskMR(ctx, mr))
	id := MRIdentity{RepositoryID: "r", ProjectPath: "org/repo", MRIID: 42}
	enabled := true
	patch := TaskMRAutomationPatch{AutoFixEnabled: &enabled}
	review := contract.ReviewedChange{RepositoryID: "r", ProjectPath: id.ProjectPath, Number: 42, HeadSHA: "other"}
	apply := func() error {
		approved := contract.WithReviewAutomation(ctx, contract.ReviewAutomationSnapshot{"gitlab": {TaskID: "t", PromptHash: contract.ReviewPromptHash(nil), Reviews: []contract.ReviewedChange{review}}})
		_, err := s.UpdateTaskMRAutomationOptionsWithMRs(approved, "t", patch, nil, []MRIdentity{id}, patch.SwitchPatch())
		return err
	}
	require.ErrorIs(t, apply(), contract.ErrReviewChanged)
	review.HeadSHA = "old"
	require.NoError(t, apply())
	enabled = false
	require.ErrorIs(t, apply(), contract.ErrReviewChanged)
	row, err := s.GetTaskMRAutomationOptionsForMR(ctx, "t", id)
	require.NoError(t, err)
	require.True(t, row.AutoFixEnabled)
}
