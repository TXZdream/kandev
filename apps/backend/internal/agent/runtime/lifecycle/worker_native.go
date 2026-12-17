package lifecycle

import (
	"context"
	"errors"
	"github.com/kandev/kandev/internal/agent/agents"
	"github.com/kandev/kandev/internal/agentctl/acpcompat"
	"github.com/kandev/kandev/internal/executors/authmode"
	"github.com/kandev/kandev/internal/task/models"
	"github.com/kdlbs/kandev/plugins/worker/managed"
)

type nativeWorkerPreparer interface {
	PrepareNativeWorker(context.Context, managed.NativeLaunch) error
}

func (r *PluginRemoteExecutor) prepareNativeWorker(ctx context.Context, launch *pluginExecutorLaunchState) error {
	req := launch.request
	p := launch.profile
	if p.Provider.Identity != "plugin:kandev-plugin-worker:worker" || !executorOwnsAgentAuth(req) {
		return nil
	}
	op := launch.operationContext
	prepare, ok := r.operations.(nativeWorkerPreparer)
	if !ok || req.LLMProxy != nil {
		return errors.New("native worker authentication unavailable")
	}
	err := prepare.PrepareNativeWorker(ctx, managed.NativeLaunch{
		Installation: p.Provider.InstallationID, Device: p.Config["worker_id"], Profile: p.ProfileID, Operation: op.OperationId,
		Task: op.TaskId, Session: op.SessionId, Digest: op.InputDigest, Agent: agentTypeFromReq(req),
	})
	if err != nil {
		return errors.New("sign in on the selected worker before starting a task")
	}
	return nil
}

func nativeAntigravity(req *LaunchRequest, a agents.Agent) bool {
	return req != nil && req.ExecutorType == string(models.ExecutorTypePluginRemote) && req.ExecutorProfileConfig["worker_id"] != "" && req.ExecutorProfileConfig[authmode.ConfigKey] == string(authmode.Executor) && acpcompat.IsAntigravity(a.ID())
}
func workerAntigravityCommand(a agents.Agent, args, resume []string) (*acpcompat.AuthPolicy, map[string]string, []string, []string, error) {
	base := a.Runtime().Cmd.Args()
	cli := []string{"agy", "acp", "--process-per-session"}
	for _, argv := range []*[]string{&args, &resume} {
		if len(*argv) == 0 {
			continue
		}
		replaced, ok := replaceCommandPrefix(*argv, base, cli)
		if !ok {
			return nil, nil, nil, nil, errors.New("invalid worker Antigravity command")
		}
		*argv = replaced
	}
	return acpcompat.AntigravityAuthPolicyForRuntime(acpcompat.AntigravityRuntimeCLI, "", false), nil, args, resume, nil
}
