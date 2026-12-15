package automation

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestConfirmedAutomationRevisions(t *testing.T) {
	s := setupTestStore(t)
	ctx := context.Background()
	a := &Automation{WorkspaceID: "ws", Name: "Weekly", Enabled: true}
	require.NoError(t, s.CreateAutomation(ctx, a))
	tr := &AutomationTrigger{AutomationID: a.ID, Type: TriggerTypeWebhook, Config: json.RawMessage("{}")}
	require.NoError(t, s.CreateTrigger(ctx, tr))
	tr, err := s.GetTrigger(ctx, tr.ID)
	require.NoError(t, err)
	rev := ReviewedEdit{WorkspaceID: a.WorkspaceID, AutomationID: a.ID, ResourceRevision: a.ResourceRevision}
	parent := WithReviewedEdit(ctx, rev)
	rev.TriggerID, rev.TriggerRevision = tr.ID, tr.TriggerRevision
	trigger := WithReviewedEdit(ctx, rev)
	enabled := true
	patch := &UpdateTriggerRequest{Enabled: &enabled}
	require.NoError(t, s.UpdateTrigger(trigger, tr.ID, patch))
	enabled = false
	require.ErrorIs(t, s.UpdateTrigger(trigger, tr.ID, patch), ErrAutomationSettingsConflict)
	rev.TriggerRevision++
	name := "Newer"
	require.NoError(t, s.UpdateAutomation(parent, a.ID, &UpdateAutomationRequest{Name: &name}))
	require.ErrorIs(t, s.UpdateTrigger(WithReviewedEdit(ctx, rev), tr.ID, patch), ErrAutomationSettingsConflict)
	require.ErrorIs(t, s.UpdateAutomation(parent, a.ID, &UpdateAutomationRequest{Enabled: &enabled}), ErrAutomationSettingsConflict)
	current, err := s.GetTrigger(ctx, tr.ID)
	require.NoError(t, err)
	require.True(t, current.Enabled)
}
