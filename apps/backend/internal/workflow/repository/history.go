package repository

import (
	"context"
	"errors"
	"slices"
	"strings"
	"time"

	"github.com/kandev/kandev/internal/workflow/models"
)

const (
	changePrefix = "change:"
	holdPrefix   = "hold:"
)

func holdTime(h *models.AssistantHold) time.Time {
	if h.ResolvedAt != nil {
		return *h.ResolvedAt
	}
	return h.CreatedAt
}

// Resolve the boundary from the stored row to preserve sub-millisecond
// precision across browser requests and exclude other workspaces' cursors.
func (r *Repository) historyBoundary(ctx context.Context, workspaceID, key string) (time.Time, error) {
	if key == "" {
		return time.Time{}, nil
	}
	if id, ok := strings.CutPrefix(key, changePrefix); ok {
		c, err := r.GetChange(ctx, id)
		if err != nil {
			return time.Time{}, err
		}
		if c.WorkspaceID == workspaceID {
			return c.CreatedAt, nil
		}
	}
	if id, ok := strings.CutPrefix(key, holdPrefix); ok {
		h, err := r.GetHold(ctx, id)
		if err != nil && !errors.Is(err, models.ErrHoldNotFound) {
			return time.Time{}, err
		}
		if err == nil && h.WorkspaceID == workspaceID && h.Status == models.HoldStatusConfirmed {
			return holdTime(h), nil
		}
	}
	return time.Time{}, models.ErrChangeNotFound
}

// ListHistory reads one extra item per source so a full final page does
// not offer an empty continuation. Both sources use the same strict boundary.
func (r *Repository) ListHistory(ctx context.Context, workspaceID, before string, limit int) (*models.HistoryPage, error) {
	at, err := r.historyBoundary(ctx, workspaceID, before)
	if err != nil {
		return nil, err
	}
	var changes []changeRow
	err = r.ro.SelectContext(ctx, &changes, r.ro.Rebind(`SELECT `+changeColumns+` FROM workspace_changes
 WHERE workspace_id = ? AND (? = '' OR (created_at, 'change:' || id) < (?, ?))
 ORDER BY created_at DESC, id DESC LIMIT ?`), workspaceID, before, at, before, limit+1)
	if err != nil {
		return nil, err
	}
	var holds []holdRow
	err = r.ro.SelectContext(ctx, &holds, r.ro.Rebind(`SELECT `+holdColumns+` FROM assistant_holds
 WHERE workspace_id = ? AND status = 'confirmed'
 AND (? = '' OR (COALESCE(resolved_at, created_at), 'hold:' || id) < (?, ?))
 ORDER BY COALESCE(resolved_at, created_at) DESC, id DESC LIMIT ?`), workspaceID, before, at, before, limit+1)
	if err != nil {
		return nil, err
	}
	entries := make([]models.HistoryEntry, 0, len(changes)+len(holds))
	for i := range changes {
		c := changes[i].change()
		entries = append(entries, models.HistoryEntry{Key: changePrefix + c.ID, At: c.CreatedAt, Change: c})
	}
	for i := range holds {
		h := holds[i].hold()
		entries = append(entries, models.HistoryEntry{Key: holdPrefix + h.ID, At: holdTime(h), Hold: h})
	}
	slices.SortFunc(entries, func(a, b models.HistoryEntry) int {
		if cmp := b.At.Compare(a.At); cmp != 0 {
			return cmp
		}
		return strings.Compare(b.Key, a.Key)
	})
	page := &models.HistoryPage{Entries: entries}
	if len(entries) > limit {
		page.Entries = entries[:limit]
		page.Next = entries[limit-1].Key
	}
	return page, nil
}
