package signalmetrics

import (
	"expvar"
	"time"

	"github.com/kandev/kandev/internal/workflow/models"
)

var (
	workspaceChanges        = expvar.NewMap("workspace_change_total")
	assistantHolds          = expvar.NewMap("assistant_hold_total")
	holdConfirmationSeconds = expvar.NewMap("assistant_hold_confirmation_seconds")
	sessionRefreshSeconds   = expvar.NewMap("session_refresh_seconds")
)

// RecordChange uses journal kinds and sources assigned by the backend.
func RecordChange(change *models.WorkspaceChange, outcome string) {
	workspaceChanges.Add(metricLabel("kind", string(change.Kind), "source", string(change.Source), "outcome", outcome), 1)
}

// RecordHold uses the registered action, including one shared action for
// plugin invocations. Object names and plugin tool arguments stay private.
func RecordHold(action string, status models.HoldStatus) {
	assistantHolds.Add(metricLabel("tool", action, "outcome", string(status)), 1)
}

// ObserveConfirmation measures time to the first successful confirmation claim.
func ObserveConfirmation(createdAt time.Time) {
	observeSeconds(holdConfirmationSeconds, createdAt)
}

// ObserveRefresh measures time until the live session change is acknowledged.
func ObserveRefresh(started time.Time) {
	observeSeconds(sessionRefreshSeconds, started)
}

func observeSeconds(buckets *expvar.Map, started time.Time) {
	if started.IsZero() {
		return
	}
	elapsed := time.Since(started)
	buckets.Add("count", 1)
	for _, bucket := range []struct {
		limit time.Duration
		label string
	}{
		{time.Second, "le_1"}, {5 * time.Second, "le_5"}, {30 * time.Second, "le_30"}, {time.Minute, "le_60"}, {5 * time.Minute, "le_300"},
	} {
		if elapsed <= bucket.limit {
			buckets.Add(bucket.label, 1)
		}
	}
	if elapsed > 5*time.Minute {
		buckets.Add("gt_300", 1)
	}
}
