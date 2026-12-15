package service

import (
	"context"
	"testing"

	"github.com/kandev/kandev/internal/prompts/models"
	"github.com/kandev/kandev/internal/prompts/store"
	"github.com/stretchr/testify/require"
)

type agentPromptWriter interface {
	CreatePromptForAgent(context.Context, string, string) (*models.Prompt, error)
	UpdatePromptContentForAgent(context.Context, string, string) (*models.Prompt, error)
	UpdatePromptForAgent(context.Context, string, *string, *string) (*models.Prompt, error)
}

// @covers AC-INTEGRATIONS-SHARED-PROMPT-WRITES-001.2
// @covers AC-INTEGRATIONS-SHARED-PROMPT-WRITES-001.9
func TestAgentPromptWrites(t *testing.T) {
	svc, cleanup := createService(t)
	t.Cleanup(cleanup)
	writer, ok := any(svc).(agentPromptWriter)
	require.True(t, ok, "prompt service must support guarded agent writes")
	ctx := context.Background()
	created, err := writer.CreatePromptForAgent(ctx, " review ", " Original ")
	require.NoError(t, err)
	require.Equal(t, "review", created.Name)
	updated, err := writer.UpdatePromptContentForAgent(ctx, " review ", " Revised ")
	require.NoError(t, err)
	require.Equal(t, created.ID, updated.ID)
	require.Equal(t, "Revised", updated.Content)
	_, err = writer.CreatePromptForAgent(ctx, "review", "duplicate")
	require.ErrorIs(t, err, ErrPromptAlreadyExists)
	_, err = writer.CreatePromptForAgent(ctx, "code-review", "duplicate builtin")
	require.ErrorIs(t, err, ErrPromptAlreadyExists)
	_, err = writer.UpdatePromptContentForAgent(ctx, "REVIEW", "wrong case")
	require.ErrorIs(t, err, ErrPromptNotFound)
	_, err = writer.UpdatePromptContentForAgent(ctx, "review", " ")
	require.ErrorIs(t, err, ErrInvalidPrompt)
	human, err := svc.CreatePrompt(ctx, "human", "Human content")
	require.NoError(t, err)
	updated, err = writer.UpdatePromptContentForAgent(ctx, human.Name, "Agent content")
	require.NoError(t, err)
	require.Equal(t, "Agent content", updated.Content)
	changed := "Bypass attempt"
	_, err = writer.UpdatePromptForAgent(ctx, human.ID, nil, &changed)
	require.NoError(t, err)
	builtin, err := svc.GetPromptByName(ctx, "code-review")
	require.NoError(t, err)
	_, err = writer.UpdatePromptContentForAgent(ctx, builtin.Name, "Agent content")
	require.ErrorIs(t, err, ErrBuiltinPrompt)
	persisted, err := svc.GetPromptByName(ctx, builtin.Name)
	require.NoError(t, err)
	require.Equal(t, builtin.Content, persisted.Content)
	expansions, err := svc.ResolvePromptReferences(ctx, "Apply @review")
	require.NoError(t, err)
	require.Equal(t, []PromptReferenceExpansion{{Name: "review", Content: "Revised"}}, expansions)
}

func TestAgentPromptRevisionRejectsRecreationAndConcurrentRename(t *testing.T) {
	svc, cleanup := createService(t)
	t.Cleanup(cleanup)
	ctx := context.Background()
	original, err := svc.CreatePrompt(ctx, "approval", "Initial")
	require.NoError(t, err)
	require.NoError(t, svc.DeletePrompt(ctx, original.ID))
	replacement, err := svc.CreatePrompt(ctx, original.Name, "Replacement")
	require.NoError(t, err)
	require.NotEqual(t, original.ID, replacement.ID)
	// A matching timestamp alone cannot authorize a different prompt.
	wrongID := WithAgentPromptRevision(ctx, original.ID, replacement.UpdatedAt)
	_, err = svc.UpdatePromptContentForAgent(wrongID, original.Name, "Unexpected")
	require.ErrorIs(t, err, store.ErrPromptWriteRejected)
	stale := WithAgentPromptRevision(ctx, replacement.ID, replacement.UpdatedAt)
	name := "approval-renamed"
	_, err = svc.UpdatePrompt(ctx, replacement.ID, &name, nil)
	require.NoError(t, err)
	body := "Unreviewed"
	_, err = svc.UpdatePromptForAgent(stale, replacement.ID, nil, &body)
	require.ErrorIs(t, err, store.ErrPromptWriteRejected)
	current, err := svc.GetPromptByID(ctx, replacement.ID)
	require.NoError(t, err)
	require.Equal(t, name, current.Name)
	require.Equal(t, "Replacement", current.Content)
}
