package service

import (
	"context"
	"testing"

	"github.com/kandev/kandev/internal/auth/authn"
	"github.com/kandev/kandev/internal/steptelemetry"
	"github.com/kandev/kandev/internal/task/models"
)

func TestColumnAutomationEntry(t *testing.T) {
	svc := &Service{}
	var calls int
	svc.SetColumnEntry(func(_ context.Context, workspace, step, source string, id int64) error {
		if workspace != "w" || step != "checks" || source != "card" || id != 42 {
			t.Fatalf("wrong entry %s %s %s %d", workspace, step, source, id)
		}
		calls++
		return nil
	})
	task := &models.Task{ID: "card", WorkspaceID: "w", WorkflowStepID: "checks", WorkflowStepTransitionID: 42}
	ctx := authn.WithIdentity(context.Background(), authn.Identity{UserID: "owner"})
	for _, trigger := range []steptelemetry.Trigger{steptelemetry.TriggerManualMove, steptelemetry.TriggerBulkMove, steptelemetry.TriggerWIPPull} {
		for _, actor := range []string{"owner", "previous"} {
			evt := steptelemetry.WithAttribution(ctx, steptelemetry.Attribution{Trigger: trigger, ActorKind: steptelemetry.ActorHuman, ActorID: actor})
			svc.dispatchColumnEntry(evt, task)
		}
	}
	svc.dispatchColumnEntry(context.Background(), task)
	if calls != 2 {
		t.Fatalf("expected just the two authenticated moves, got %d", calls)
	}
}
