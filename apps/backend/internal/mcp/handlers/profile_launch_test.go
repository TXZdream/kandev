package handlers

import (
	"context"
	"errors"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/kandev/kandev/internal/agent/registry"
	agentruntime "github.com/kandev/kandev/internal/agent/runtime"
	"github.com/kandev/kandev/internal/agent/runtime/lifecycle"
	"github.com/kandev/kandev/internal/agent/settings/store"
	"github.com/kandev/kandev/internal/secrets"
)

type profileLaunchCapture struct {
	*lifecycle.StandaloneExecutor
	request *lifecycle.ExecutorCreateRequest
}

var errCapturedProfileLaunch = errors.New("captured profile launch")

func (c *profileLaunchCapture) CreateInstance(_ context.Context, req *lifecycle.ExecutorCreateRequest) (*lifecycle.ExecutorInstance, error) {
	c.request = req
	return nil, errCapturedProfileLaunch
}

type profileLaunchSecrets struct{ secrets.SecretStore }

func (profileLaunchSecrets) Get(_ context.Context, id string) (*secrets.Secret, error) {
	if id != "private-key" {
		return nil, errors.New("unexpected provider reference")
	}
	return &secrets.Secret{ID: id, Scope: secrets.ScopeGlobal}, nil
}

func (profileLaunchSecrets) Reveal(_ context.Context, id string) (string, error) {
	if id != "private-key" {
		return "", errors.New("unexpected provider reference")
	}
	return "private-fixture-value", nil
}

// Use one lifecycle manager across the approval to catch stale routing on a new launch.
func verifyProfileLaunchAfterApproval(t *testing.T, h *Handlers, repo store.Repository, id string) func() {
	t.Helper()
	reg := registry.NewRegistry(h.logger)
	reg.LoadDefaults()
	executors := lifecycle.NewExecutorRegistry(h.logger)
	capture := &profileLaunchCapture{StandaloneExecutor: lifecycle.NewStandaloneExecutor(nil, "", 0, h.logger)}
	executors.Register(capture)
	manager := lifecycle.NewManager(
		reg, nil, executors, nil, lifecycle.NewStoreProfileResolver(repo, reg),
		nil, lifecycle.ExecutorFallbackWarn, t.TempDir(), h.logger,
	)
	t.Cleanup(func() { require.NoError(t, manager.Stop()) })
	grades := agentruntime.NewProfileExecutionResolver(repo, nil, false)
	ctx := t.Context()
	before, err := manager.ResolveAgentProfile(ctx, id)
	require.NoError(t, err)
	require.Empty(t, before.ProviderKind)
	require.Equal(t, "code", before.Model)
	grade, err := grades.LogicalExecutionGrade(ctx, id)
	require.NoError(t, err)
	require.Empty(t, grade)
	return func() {
		t.Helper()
		info, err := manager.ResolveAgentProfile(ctx, id)
		require.NoError(t, err)
		require.Equal(t, "approved-model", info.Model)
		require.Equal(t, "selected", info.MCPSelectionMode)
		require.Equal(t, []string{"private-server"}, info.MCPSelectedServers)
		grade, err := grades.LogicalExecutionGrade(ctx, id)
		require.NoError(t, err)
		require.Equal(t, "fast", grade)
		launch := func(session string) error {
			_, err := manager.Launch(ctx, &lifecycle.LaunchRequest{
				TaskID: "task-1", SessionID: session, AgentProfileID: id, WorkspaceID: "ws-parity",
				IsEphemeral: true, WorkspacePath: t.TempDir(), ExecutorType: "local",
			})
			return err
		}
		require.ErrorIs(t, launch("missing-secret"), lifecycle.ErrProviderMisconfigured)
		require.Nil(t, capture.request)
		manager.SetSecretStore(profileLaunchSecrets{})
		require.ErrorIs(t, launch("configured"), errCapturedProfileLaunch)
		req := capture.request
		require.NotNil(t, req)
		require.Equal(t, id, req.AgentProfileID)
		require.Equal(t, "private-fixture-value", req.Env["OPENAI_API_KEY"])
		require.NotNil(t, req.ProviderGatewayAuth)
		require.Equal(t, "gateway", req.ProviderGatewayAuth.MethodID)
		gateway := req.ProviderGatewayAuth.Meta["gateway"].(map[string]any)
		require.Equal(t, "https://private.example/v1", gateway["baseUrl"])
		require.Equal(t, "Bearer private-fixture-value", gateway["headers"].(map[string]any)["Authorization"])
	}
}
