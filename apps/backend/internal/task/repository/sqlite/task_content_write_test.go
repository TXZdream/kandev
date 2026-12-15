package sqlite

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/kandev/kandev/internal/task/contract"
	"github.com/kandev/kandev/internal/task/models"
)

func TestTaskContentWriteRequiresObservedVersion(t *testing.T) {
	t.Run("sqlite", func(t *testing.T) { checkTaskContentVersions(t, newRepoForSessionTests(t)) })
	t.Run("postgres", func(t *testing.T) { checkTaskContentVersions(t, openPostgresRepo(t)) })
}

func checkTaskContentVersions(t *testing.T, r *Repository) {
	t.Helper()
	ctx := context.Background()
	const id = "content-task"
	seedWalkthroughTask(t, ctx, r, id)
	writes := map[string]func(context.Context, string) error{
		"walkthrough": func(ctx context.Context, value string) error {
			return r.CreateTaskWalkthrough(ctx, &models.TaskWalkthrough{TaskID: id, Title: value, Steps: []models.WalkthroughStep{{File: "a.go", Line: 1, Text: value}}})
		},
		"document": func(ctx context.Context, value string) error {
			d := &models.TaskDocument{TaskID: id, Key: "brief", Title: value, Content: value, Type: "custom", AuthorKind: "agent", AuthorName: "Agent"}
			rev := &models.TaskDocumentRevision{TaskID: id, DocumentKey: d.Key, Title: value, Content: value, AuthorKind: d.AuthorKind, AuthorName: d.AuthorName}
			return r.WriteDocumentRevision(ctx, d, rev, nil)
		},
		"plan": func(ctx context.Context, value string) error {
			p := &models.TaskPlan{TaskID: id, Title: value, Content: value}
			rev := &models.TaskPlanRevision{TaskID: id, Title: value, Content: value, AuthorKind: "agent", AuthorName: "Agent"}
			return r.WritePlanRevision(ctx, p, rev, nil, false, false)
		},
	}
	for kind, write := range writes {
		t.Run(kind, func(t *testing.T) {
			v := contract.TaskContentVersion{TaskID: id, WorkspaceID: "ws-wt", WorkflowID: "wf-wt"}
			create := &contract.ContentWrite{Expected: v}
			require.NoError(t, write(contract.WithContentWrite(ctx, create), "initial"))
			require.NotEmpty(t, create.Saved.ID)
			require.ErrorIs(t, write(contract.WithContentWrite(ctx, &contract.ContentWrite{Expected: v}), "duplicate"), contract.ErrContentChanged)
			other := create.Saved
			other.WorkflowID = "moved"
			require.ErrorIs(t, write(contract.WithContentWrite(ctx, &contract.ContentWrite{Expected: other}), "foreign"), contract.ErrContentChanged)
			edit := &contract.ContentWrite{Expected: create.Saved}
			require.NoError(t, write(contract.WithContentWrite(ctx, edit), "updated"))
			require.Equal(t, create.Saved.ID, edit.Saved.ID)
			require.ErrorIs(t, write(contract.WithContentWrite(ctx, &contract.ContentWrite{Expected: create.Saved}), "stale"), contract.ErrContentChanged)
			if kind == "document" {
				require.ErrorIs(t, r.DeleteDocument(contract.WithReviewedTaskDeletion(ctx, create.Saved), id, "brief"), contract.ErrContentChanged)
			}
		})
	}
	p, err := r.GetTaskPlan(ctx, id)
	require.NoError(t, err)
	require.Equal(t, "updated", p.Content)
	d, err := r.GetDocument(ctx, id, "brief")
	require.NoError(t, err)
	require.Equal(t, "updated", d.Content)
	w, err := r.GetTaskWalkthrough(ctx, id)
	require.NoError(t, err)
	require.Equal(t, "updated", w.Steps[0].Text)
}
