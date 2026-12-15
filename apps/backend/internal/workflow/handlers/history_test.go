package handlers

import (
	"context"
	"encoding/json"
	"net/http"
	"testing"
	"time"

	"github.com/kandev/kandev/internal/workflow/models"
	"github.com/stretchr/testify/require"
)

func TestHTTPHistoryPagination(t *testing.T) {
	h, _ := setupChangeRouter(t)
	ctx := context.Background()
	base := time.Date(2026, 12, 11, 10, 0, 0, 123456000, time.UTC)
	insert := func(id, workspace string, at time.Time) {
		require.NoError(t, h.repo.InsertChange(ctx, &models.WorkspaceChange{
			ID: id, WorkspaceID: workspace, Kind: models.ChangeKindTaskUpdate, CreatedAt: at,
			Before: json.RawMessage("{}"), After: json.RawMessage("{}"),
		}))
	}
	insert("a", "ws-1", base)
	insert("b", "ws-1", base)
	insert("other", "ws-2", base)
	insert("new", "ws-1", base.Add(time.Minute))
	for _, id := range []string{"pending", "confirmed"} {
		require.NoError(t, h.repo.InsertHold(ctx, &models.AssistantHold{ID: id, WorkspaceID: "ws-1", CreatedAt: base.Add(-time.Hour)}))
	}
	moved, err := h.repo.TransitionHold(ctx, "confirmed", models.HoldStatusHeld, models.HoldStatusConfirmed, "user", "", base)
	require.NoError(t, err)
	require.True(t, moved)
	const path = "/api/v1/workspaces/ws-1/change-history?limit=2&before="
	fetch := func(before string) ([]string, string) {
		rec := doRaw(t, h, http.MethodGet, path+before, "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var page struct {
			Entries []struct {
				Key string `json:"key"`
			} `json:"entries"`
			Next string `json:"next"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &page))
		keys := []string{}
		for _, entry := range page.Entries {
			keys = append(keys, entry.Key)
		}
		return keys, page.Next
	}
	keys, cursor := fetch("")
	require.Equal(t, []string{"change:new", "hold:confirmed"}, keys)
	require.Equal(t, "hold:confirmed", cursor)
	insert("later", "ws-1", base.Add(time.Hour))
	keys, cursor = fetch(cursor)
	require.Equal(t, []string{"change:b", "change:a"}, keys)
	require.Empty(t, cursor)
	keys, _ = fetch("change:b")
	require.Equal(t, []string{"change:a"}, keys)
	for _, invalid := range []string{"change:other", "hold:pending", "unknown"} {
		require.Equal(t, http.StatusNotFound, doRaw(t, h, http.MethodGet, path+invalid, "").Code)
	}
}
