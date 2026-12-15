package backendapp

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/jmoiron/sqlx"
	"github.com/stretchr/testify/require"

	"github.com/kandev/kandev/internal/auth/authn"
	"github.com/kandev/kandev/internal/automation"
	mcpprofile "github.com/kandev/kandev/internal/mcp/profile"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	promptservice "github.com/kandev/kandev/internal/prompts/service"
	promptstore "github.com/kandev/kandev/internal/prompts/store"
	"github.com/kandev/kandev/internal/settingscatalog"
	"github.com/kandev/kandev/internal/testutil"
)

type automationReviewRepo struct{}

func (automationReviewRepo) GetRepository(_ context.Context, id string) (string, string, bool) {
	return "ws", "main", id == "repo"
}

func TestAutomationSettingsWrites(t *testing.T) {
	t.Run("sqlite", func(t *testing.T) {
		db, err := sqlx.Open("sqlite3", ":memory:")
		require.NoError(t, err)
		db.SetMaxOpenConns(1)
		t.Cleanup(func() { require.NoError(t, db.Close()) })
		checkReviewedWrites(t, db)
	})
	t.Run("postgres", func(t *testing.T) {
		checkReviewedWrites(t, testutil.OpenIsolatedPostgres(t, testutil.PostgresDSNFromEnv(t)))
	})
}

func checkReviewedWrites(t *testing.T, db *sqlx.DB) {
	owner := authn.WithIdentity(t.Context(), authn.Identity{Synthetic: true})
	ctx := mcpscope.WithPrincipal(owner, mcpscope.Principal{WorkspaceID: "ws", CallerTaskID: "task", CallerSessionID: "session", Surface: mcpprofile.SurfaceKanbanTask})
	reg, err := settingscatalog.DefaultRegistry()
	require.NoError(t, err)
	store, err := automation.NewStore(db, db)
	require.NoError(t, err)
	svc := automation.NewService(store, nil, newTestLogger())
	svc.SetRepositoryLookup(automationReviewRepo{})
	repo, _, err := promptstore.Provide(db, db)
	require.NoError(t, err)
	prompts := promptservice.NewService(repo)
	ops := &settingsOperations{registry: reg, deps: settingsDomainDependencies{automation: svc, prompts: prompts}}
	t.Run("prompt", func(t *testing.T) {
		prompt, err := prompts.CreatePrompt(ctx, "Shared", "Initial")
		require.NoError(t, err)
		_, err = db.ExecContext(ctx, db.Rebind("UPDATE custom_prompts SET source='override',alternate_content='private-original' WHERE id=?"), prompt.ID)
		require.NoError(t, err)
		prompt, err = prompts.GetPromptByID(ctx, prompt.ID)
		require.NoError(t, err)
		reviewed := promptservice.WithAgentPromptRevision(ctx, prompt.ID, prompt.UpdatedAt)
		checkReviewedPatch(t, ops, reviewed, "prompt", prompt.ID, map[string]any{"name": "Renamed", "content": "New"}, promptstore.ErrPromptWriteRejected)
		_, err = db.ExecContext(ctx, db.Rebind("UPDATE custom_prompts SET source='sync' WHERE id=?"), prompt.ID)
		require.NoError(t, err)
		read, err := ops.readPrompt(ctx, prompt.ID)
		require.NoError(t, err)
		require.Equal(t, false, read["allow_agent_edits"])
		_, err = ops.updatePrompt(ctx, prompt.ID, map[string]json.RawMessage{"content": json.RawMessage(`"Rejected"`)})
		require.ErrorIs(t, err, promptservice.ErrPromptSyncManaged)
	})
	a := &automation.Automation{WorkspaceID: "ws", Name: "Weekly"}
	require.NoError(t, store.CreateAutomation(ctx, a))
	tr := &automation.AutomationTrigger{AutomationID: a.ID, Type: automation.TriggerTypeWebhook, Config: json.RawMessage("{}")}
	require.NoError(t, store.CreateTrigger(ctx, tr))
	t.Run("automation", func(t *testing.T) {
		current, err := store.GetAutomation(ctx, a.ID)
		require.NoError(t, err)
		reviewed := automation.WithReviewedEdit(ctx, automation.ReviewedEdit{WorkspaceID: "ws", AutomationID: a.ID, ResourceRevision: current.ResourceRevision})
		checkReviewedPatch(t, ops, reviewed, "automation", a.ID, map[string]any{
			"name": "Daily", "description": "Daily check", "prompt": "Check", "enabled": true, "workflow_id": "flow", "workflow_step_id": "start",
			"agent_profile_id": "agent", "executor_profile_id": "exec", "repository_mode": "selected", "task_mode": "normal_task",
			"repositories":        []any{map[string]any{"repository_id": "repo", "base_branch": "dev"}},
			"task_title_template": "Check PR", "max_concurrent_runs": float64(2), "continuation_policy": "reuse_per_pr",
			"follow_up_prompt": "Check again", "pr_continuation_step_id": "review", "pr_merged_action": "archive", "pr_closed_action": "delete",
			"retry_policy": map[string]any{"mode": "finite", "max_retries": "3", "delay_seconds": "60", "backoff": "fixed", "history_mode": "timeline"},
		}, automation.ErrAutomationSettingsConflict)
	})
	t.Run("trigger", func(t *testing.T) {
		current, err := store.GetAutomation(ctx, a.ID)
		require.NoError(t, err)
		trigger, err := store.GetTrigger(ctx, tr.ID)
		require.NoError(t, err)
		reviewed := automation.WithReviewedEdit(ctx, automation.ReviewedEdit{WorkspaceID: "ws", AutomationID: a.ID, ResourceRevision: current.ResourceRevision, TriggerID: tr.ID, TriggerRevision: trigger.TriggerRevision})
		checkReviewedPatch(t, ops, reviewed, "automation_trigger", tr.ID, map[string]any{"enabled": true, "config": map[string]any{"filters": []any{map[string]any{"path": "branch", "op": "eq", "values": []any{"dev"}}}}}, automation.ErrAutomationSettingsConflict)
	})
}

func checkReviewedPatch(t *testing.T, ops *settingsOperations, ctx context.Context, kind, id string, fields map[string]any, stale error) {
	t.Helper()
	target := settingscatalog.ResourceTarget{ResourceType: kind, ResourceID: &id}
	domain, ok := ops.registry.Domain(kind)
	require.True(t, ok)
	changes := map[string]json.RawMessage{}
	var keys []string
	for _, f := range domain.Fields {
		if !f.Writable {
			continue
		}
		require.Contains(t, fields, f.FieldPath)
		raw, err := json.Marshal(fields[f.FieldPath])
		require.NoError(t, err)
		changes[f.Key] = raw
		keys = append(keys, f.Key)
	}
	require.Len(t, keys, len(fields))
	response, err := ops.UpdateSettings(ctx, target, changes, nil)
	require.NoError(t, err)
	public, err := json.Marshal(response)
	require.NoError(t, err)
	require.NotContains(t, string(public), "private-original")
	result, err := ops.ReadSettings(ctx, target, keys)
	require.NoError(t, err)
	if kind == "automation_trigger" {
		tr, err := ops.deps.automation.GetTrigger(ctx, id)
		require.NoError(t, err)
		require.JSONEq(t, string(changes["automation_trigger.config"]), string(tr.Config))
		require.NotContains(t, string(public), `"dev"`)
		fields["config"] = map[string]any{"filters": []any{map[string]any{"path": "[redacted]", "op": "[redacted]", "values": "[redacted]", "redacted": true}}}
	}
	require.Equal(t, fields, result.(map[string]any)["values"])
	_, err = ops.UpdateSettings(ctx, target, changes, nil)
	require.ErrorIs(t, err, stale)
}
