package storage

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/kandev/kandev/internal/settingscatalog/review"
	"github.com/stretchr/testify/require"
)

func TestReviewedMaintenancePatch(t *testing.T) {
	store, _ := newTestStores(t)
	ctx := context.Background()
	current, err := store.GetSettings(ctx)
	require.NoError(t, err)
	digest, err := review.Fingerprint(current)
	require.NoError(t, err)
	approved := review.WithState(ctx, review.State{Kind: review.Storage, Digest: digest})
	patch := map[string]json.RawMessage{"idle_for_minutes": json.RawMessage("15")}
	updated, err := store.PatchSettingsWithConfirmations(approved, patch, SaveConfirmations{})
	require.NoError(t, err)
	require.Equal(t, 15, updated.IdleForMinutes)
	patch["idle_for_minutes"] = json.RawMessage("20")
	_, err = store.PatchSettingsWithConfirmations(approved, patch, SaveConfirmations{})
	require.ErrorIs(t, err, review.ErrChanged)
	got, err := store.GetSettings(ctx)
	require.NoError(t, err)
	require.Equal(t, updated, got)
}
