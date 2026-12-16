package backendapp

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/jmoiron/sqlx"
	"github.com/stretchr/testify/require"

	"github.com/kandev/kandev/internal/agent/agents"
	"github.com/kandev/kandev/internal/agent/registry"
	"github.com/kandev/kandev/internal/agent/settings/controller"
	"github.com/kandev/kandev/internal/agent/settings/dto"
	"github.com/kandev/kandev/internal/agent/settings/models"
	"github.com/kandev/kandev/internal/agent/settings/store"
	"github.com/kandev/kandev/internal/auth/authn"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/settingscatalog"
	"github.com/kandev/kandev/internal/testutil"
)

func TestProfileSettingsParity(t *testing.T) {
	t.Run("sqlite", func(t *testing.T) {
		db, err := sqlx.Open("sqlite3", ":memory:")
		require.NoError(t, err)
		db.SetMaxOpenConns(1)
		t.Cleanup(func() { require.NoError(t, db.Close()) })
		checkProfileSettings(t, db)
	})
	t.Run("postgres", func(t *testing.T) {
		checkProfileSettings(t, testutil.OpenIsolatedPostgres(t, testutil.PostgresDSNFromEnv(t)))
	})
}

func checkProfileSettings(t *testing.T, db *sqlx.DB) {
	ctx := authn.WithIdentity(t.Context(), authn.Identity{Synthetic: true})
	log := newTestLogger()
	repo, _, err := store.Provide(db, db, log)
	require.NoError(t, err)
	reg := registry.NewRegistry(log)
	require.NoError(t, reg.Register(agents.NewCodexACP()))
	require.NoError(t, reg.Register(agents.NewCopilotACP()))
	require.NoError(t, reg.Register(agents.NewDynamicAgent()))
	ctrl := controller.NewController(repo, nil, reg, nil, log)
	ctrl.SetDynamicAgentRoutingEnabled(true)
	catalog, err := buildSettingsRegistry()
	require.NoError(t, err)
	ops := &settingsOperations{registry: catalog, profiles: ctrl}
	for _, name := range []string{"codex-acp", agents.CopilotACPAgentID, agents.DynamicAgentID} {
		require.NoError(t, repo.CreateAgent(ctx, &models.Agent{ID: name, Name: name, SupportsMCP: true}))
	}
	makeProfile := func(t *testing.T, agent string) *models.AgentProfile {
		p := &models.AgentProfile{AgentID: agent, Name: t.Name() + agent, Model: "original"}
		require.NoError(t, repo.CreateAgentProfile(ctx, p))
		return p
	}
	p := makeProfile(t, "codex-acp")
	t.Run("wrong_workspace", func(t *testing.T) {
		foreign := "foreign"
		other := &models.AgentProfile{AgentID: p.AgentID, Name: "Other", WorkspaceID: foreign}
		require.NoError(t, repo.CreateAgentProfile(ctx, other))
		caller := mcpscope.WithPrincipal(ctx, mcpscope.Principal{WorkspaceID: "workspace", CallerTaskID: "task", CallerSessionID: "session"})
		_, err := ops.ReadSettings(caller, settingscatalog.ResourceTarget{ResourceType: "agent_profile_mcp", ResourceID: &other.ID}, []string{"enabled"})
		require.Error(t, err)
		for kind, id := range map[string]string{"agent": p.AgentID, "agent_profile": p.ID} {
			target := settingscatalog.ResourceTarget{ResourceType: kind, ResourceID: &id, WorkspaceID: &foreign}
			fields := map[string]any{"name": "Rejected"}
			if kind == "agent" {
				fields = map[string]any{"mcp_config_path": "wrong"}
			}
			changes, keys := sourcePatch(t, ops, target, fields)
			_, err := ops.ReadSettings(ctx, target, keys)
			require.Error(t, err)
			_, err = ops.UpdateSettings(ctx, target, changes, nil)
			require.Error(t, err)
		}
	})
	t.Run("model", func(t *testing.T) { checkModelSettings(t, ctx, ops, repo, p) })
	t.Run("agent", func(t *testing.T) {
		target := settingscatalog.ResourceTarget{ResourceType: "agent", ResourceID: &p.AgentID}
		checkAgentValues(t, ctx, ops, target, map[string]any{"supports_mcp": false, "mcp_config_path": "agents/mcp.json"}, nil)
		checkAgentValues(t, ctx, ops, target, map[string]any{"supports_mcp": true, "mcp_config_path": nil}, nil)
	})
	t.Run("servers", func(t *testing.T) { checkServerSettings(t, ctx, ops, makeProfile(t, agents.CopilotACPAgentID).ID) })
	t.Run("copilot", func(t *testing.T) {
		cp := makeProfile(t, agents.CopilotACPAgentID)
		target := settingscatalog.ResourceTarget{ResourceType: "agent_profile", ResourceID: &cp.ID}
		checkAgentValues(t, ctx, ops, target, map[string]any{"copilot_selected_plugins": []any{"installed:copilot-plugins/spark"}}, nil)
		checkAgentValues(t, ctx, ops, target, map[string]any{"copilot_selected_plugins": []any{}}, nil)
	})
	t.Run("dynamic", func(t *testing.T) { checkDynamicSettings(t, ctx, ops, makeProfile(t, "codex-acp").ID) })
}

func checkModelSettings(t *testing.T, ctx context.Context, ops *settingsOperations, repo store.Repository, p *models.AgentProfile) {
	target := settingscatalog.ResourceTarget{ResourceType: "agent_profile", ResourceID: &p.ID}
	fields := map[string]any{
		"execution_grade": "fast", "name": "Edited", "model": "approved", "fallback_model": "backup", "auto_fallback": true,
		"require_exact_model": true, "mode": "plan", "config_options": map[string]any{"reasoning_effort": "high"},
		"allow_indexing": true, "auto_approve": true, "enabled": false, "cli_flags": []any{map[string]any{"description": "Trace", "flag": "--verbose", "enabled": true}},
		"env_vars": []any{map[string]any{"key": "MODE", "value": "private-env"}}, "command_prefix": "env",
		"provider_kind": models.ProviderKindOpenAICompatible, "provider_base_url": "https://provider.example/v1", "provider_api_key_secret_id": "private-key",
		"cursor_mcp_auth_enabled": false, "cursor_plugins_mcp_enabled": false, "mcp_selection_mode": "selected", "mcp_selected_servers": []any{"docs"},
	}
	checkAgentValues(t, ctx, ops, target, fields, map[string]any{"provider_api_key_secret_id": "[redacted]", "env_vars": []any{map[string]any{"key": "MODE", "value": "[redacted]", "redacted": true}}})
	saved, err := repo.GetAgentProfile(ctx, p.ID)
	require.NoError(t, err)
	require.Equal(t, "private-key", saved.ProviderAPIKeySecretID)
	nested, err := ops.ReadSettings(ctx, settingscatalog.ResourceTarget{ResourceType: "agent", ResourceID: &p.AgentID}, []string{"agent.profiles"})
	require.NoError(t, err)
	raw, err := json.Marshal(nested)
	require.NoError(t, err)
	require.Contains(t, string(raw), "Edited")
	require.NotContains(t, string(raw), "private-")
	require.Equal(t, "private-env", saved.EnvVars[0].Value)
	_, err = ops.UpdateSettings(ctx, target, map[string]json.RawMessage{"require_exact_model": json.RawMessage("false"), "cli_passthrough": json.RawMessage("true")}, nil)
	require.Error(t, err)
	checkAgentValues(t, ctx, ops, target, map[string]any{"require_exact_model": false, "cli_passthrough": true, "provider_kind": "", "provider_base_url": "", "provider_api_key_secret_id": ""}, nil)
	_, err = ops.UpdateSettings(ctx, target, map[string]json.RawMessage{"name": json.RawMessage(`"Rejected"`), "dynamic": json.RawMessage(`{"version":1,"candidates":[]}`)}, nil)
	require.Error(t, err)
	saved, err = repo.GetAgentProfile(ctx, p.ID)
	require.NoError(t, err)
	require.Equal(t, "Edited", saved.Name)
}

func checkAgentValues(t *testing.T, ctx context.Context, ops *settingsOperations, target settingscatalog.ResourceTarget, fields, expected map[string]any) {
	t.Helper()
	changes, keys := sourcePatch(t, ops, target, fields)
	response, err := ops.UpdateSettings(ctx, target, changes, nil)
	require.NoError(t, err)
	read, err := ops.ReadSettings(ctx, target, keys)
	require.NoError(t, err)
	raw, err := json.Marshal([]any{response, read})
	require.NoError(t, err)
	require.NotContains(t, string(raw), "private-")
	for k, v := range expected {
		fields[k] = v
	}
	require.Equal(t, fields, read.(map[string]any)["values"])
}

func checkServerSettings(t *testing.T, ctx context.Context, ops *settingsOperations, id string) {
	target := settingscatalog.ResourceTarget{ResourceType: "agent_profile_mcp", ResourceID: &id}
	list, err := ops.ListSettingsResources(ctx, "agent_profile_mcp", nil, id, 10, "")
	require.NoError(t, err)
	resources := list.(map[string]any)["resources"].([]map[string]any)
	require.Len(t, resources, 1)
	require.Equal(t, target, resources[0]["target"])
	servers := map[string]any{"docs": map[string]any{"type": "stdio", "command": "private-bin", "args": []string{"private-arg"}, "env": map[string]string{"MODE": "private-env"}}}
	changes, keys := sourcePatch(t, ops, target, map[string]any{"enabled": true, "servers": servers})
	response, err := ops.UpdateSettings(ctx, target, changes, nil)
	require.NoError(t, err)
	saved, err := ops.profiles.GetAgentProfileMcpConfig(ctx, id)
	require.NoError(t, err)
	require.True(t, saved.Enabled)
	require.Equal(t, "private-env", saved.Servers["docs"].Env["MODE"])
	require.Equal(t, []string{"private-arg"}, saved.Servers["docs"].Args)
	read, err := ops.ReadSettings(ctx, target, keys)
	require.NoError(t, err)
	public, err := json.Marshal([]any{response, read})
	require.NoError(t, err)
	require.NotContains(t, string(public), "private-")
	require.Contains(t, string(public), "docs")
	summary, err := json.Marshal(read.(map[string]any)["values"].(map[string]any)["servers"])
	require.NoError(t, err)
	require.JSONEq(t, `{"docs":{"type":"stdio","redacted":true}}`, string(summary))
	_, err = ops.UpdateSettings(ctx, target, map[string]json.RawMessage{"servers": summary}, nil)
	require.Error(t, err)
}

func checkDynamicSettings(t *testing.T, ctx context.Context, ops *settingsOperations, id string) {
	policy := &dto.DynamicAgentPolicyDTO{Version: 1, Transient: dto.DynamicErrorPolicyDTO{OnExhausted: "skip"}, Hard: dto.DynamicErrorPolicyDTO{OnExhausted: "skip"}}
	created, err := ops.profiles.CreateProfile(ctx, controller.CreateProfileRequest{AgentID: agents.DynamicAgentID, Name: "Balanced", Dynamic: &dto.DynamicAgentProfileDTO{Candidates: []dto.DynamicAgentCandidateDTO{{ExecutionProfileID: id, Enabled: true, Policies: policy}}}})
	require.NoError(t, err)
	target := settingscatalog.ResourceTarget{ResourceType: "agent_profile", ResourceID: &created.ID}
	created.Dynamic.Candidates[0].Enabled = false
	changes, keys := sourcePatch(t, ops, target, map[string]any{"dynamic": created.Dynamic})
	_, err = ops.UpdateSettings(ctx, target, changes, nil)
	require.NoError(t, err)
	changes["agent_profile.name"] = json.RawMessage(`"Stale"`)
	_, err = ops.UpdateSettings(ctx, target, changes, nil)
	require.Error(t, err)
	read, err := ops.ReadSettings(ctx, target, append(keys, "name"))
	require.NoError(t, err)
	values := read.(map[string]any)["values"].(map[string]any)
	require.Equal(t, "Balanced", values["name"])
	doc := values["dynamic"].(map[string]any)
	require.Equal(t, float64(2), doc["version"])
	require.Equal(t, false, doc["candidates"].([]any)[0].(map[string]any)["enabled"])
}
