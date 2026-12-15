package handlers

import (
	"context"
	"net/http"
	"testing"

	"github.com/stretchr/testify/require"

	agentcontroller "github.com/kandev/kandev/internal/agent/settings/controller"
	agentmodels "github.com/kandev/kandev/internal/agent/settings/models"
	mcpprofile "github.com/kandev/kandev/internal/mcp/profile"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/orchestrator"
	promptservice "github.com/kandev/kandev/internal/prompts/service"
	"github.com/kandev/kandev/internal/task/models"
	wf "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

func TestSessionActionsRejectAnotherSender(t *testing.T) {
	svc, repo := newTestTaskService(t)
	sender, target, sess := seedTaskWithSession(t, svc, repo, models.TaskSessionStateRunning)
	h, orch := newMessageTaskHandler(t, svc, repo)
	d := ws.NewDispatcher()
	h.RegisterHandlers(d)
	ctx := mcpscope.WithPrincipal(t.Context(), mcpscope.Principal{WorkspaceID: sender.WorkspaceID, CallerTaskID: sender.ID, CallerSessionID: "sender-sess-1", Surface: mcpprofile.SurfaceKanbanTask})
	for _, action := range []string{ws.ActionMCPSpawnSession, ws.ActionMCPMessageTask, ws.ActionMCPStopTask} {
		payload := spawnPayload(target.ID, "private", target.ID, sess.ID)
		resp, err := d.Dispatch(ctx, makeWSMessage(t, action, payload))
		require.NoError(t, err)
		assertWSError(t, resp, ws.ErrorCodeForbidden)
	}
	require.Empty(t, orch.launchCalls)
}

func TestStopChildHoldBindsActiveSessions(t *testing.T) {
	svc, repo := newTestTaskService(t)
	parent, child, session := seedChildTaskWithSession(t, svc, repo, models.TaskSessionStateRunning)
	require.NoError(t, repo.CreateTaskSession(t.Context(), &models.TaskSession{ID: "caller", TaskID: parent.ID, State: models.TaskSessionStateRunning}))
	f := newHoldFixture(t)
	stopper := &recordingTaskStopper{result: orchestrator.CoordinatorTaskStopResult{Status: orchestrator.CoordinatorTaskStopStatusStopped}}
	f.handlers.taskSvc = svc
	f.handlers.stopTaskGetter = svc.GetTask
	f.handlers.taskStopper = stopper
	ctx := mcpscope.WithPrincipal(t.Context(), mcpscope.Principal{WorkspaceID: parent.WorkspaceID, CallerTaskID: parent.ID, CallerSessionID: "caller", Surface: mcpprofile.SurfaceKanbanTask})
	request := func() string {
		resp, err := f.dispatcher.Dispatch(ctx, makeWSMessage(t, ws.ActionMCPStopTask, map[string]any{"task_id": child.ID, "sender_task_id": parent.ID}))
		require.NoError(t, err)
		return "/api/v1/workspaces/" + parent.WorkspaceID + "/holds/" + holdIDFrom(t, resp)
	}
	resolve := func(path string) wf.AssistantHold {
		return holdFromBody(t, f.routes(http.MethodPost, path, http.StatusOK))
	}
	cancelled := resolve(request() + "/cancel")
	require.Equal(t, wf.HoldStatusCancelled, cancelled.Status)
	require.Equal(t, child.Title, cancelled.Affected[0].Name)
	require.Equal(t, session.ID, cancelled.Affected[1].ID)
	stale := request()
	require.NoError(t, repo.CreateTaskSession(t.Context(), &models.TaskSession{ID: "replacement", TaskID: child.ID, State: models.TaskSessionStateRunning}))
	require.Equal(t, wf.HoldStatusFailed, resolve(stale+"/confirm").Status)
	require.Empty(t, stopper.calls)
	fresh := request() + "/confirm"
	require.Equal(t, wf.HoldStatusConfirmed, resolve(fresh).Status)
	require.Equal(t, wf.HoldStatusConfirmed, resolve(fresh).Status)
	require.Equal(t, []string{child.ID}, stopper.calls)
}

func TestSpawnSessionHoldUsesReviewedProfile(t *testing.T) {
	svc, repo := newTestTaskService(t)
	_, target, sess := seedTaskWithSession(t, svc, repo, models.TaskSessionStateRunning)
	_, agents, profiles := newAgentSettingsHandlers(t)
	profile := &agentmodels.AgentProfile{AgentID: "agent-1", Name: "Review agent", Enabled: true, CommandPrefix: "private-command"}
	require.NoError(t, agents.CreateAgentProfile(t.Context(), profile))
	f := newHoldFixture(t)
	_, launcher := newMessageTaskHandler(t, svc, repo)
	f.handlers.taskSvc = svc
	f.handlers.sessionLauncher = launcher
	f.handlers.agentSettingsCtrl = profiles
	ctx := mcpscope.WithPrincipal(t.Context(), mcpscope.Principal{WorkspaceID: target.WorkspaceID, CallerTaskID: target.ID, CallerSessionID: sess.ID, Surface: mcpprofile.SurfaceKanbanTask})
	payload := spawnPayload(target.ID, "private-instructions", target.ID, sess.ID)
	payload["agent_profile_id"] = profile.ID
	request := func() string {
		resp, err := f.dispatcher.Dispatch(ctx, makeWSMessage(t, ws.ActionMCPSpawnSession, payload))
		require.NoError(t, err)
		return "/api/v1/workspaces/" + target.WorkspaceID + "/holds/" + holdIDFrom(t, resp)
	}
	confirm := func(path string) wf.AssistantHold {
		return holdFromBody(t, f.routes(http.MethodPost, path+"/confirm", http.StatusOK))
	}
	stale := request()
	public := string(f.routes(http.MethodGet, "/api/v1/workspaces/ws-1/holds?status=held", http.StatusOK))
	require.Contains(t, public, "Review agent")
	require.NotContains(t, public, "private-")
	updated := "New name"
	_, err := profiles.UpdateProfile(ctx, agentcontroller.UpdateProfileRequest{ID: profile.ID, Name: &updated})
	require.NoError(t, err)
	require.Equal(t, wf.HoldStatusFailed, confirm(stale).Status)
	require.Empty(t, launcher.launchCalls)
	fresh := request()
	require.Empty(t, launcher.launchCalls)
	require.Equal(t, wf.HoldStatusConfirmed, confirm(fresh).Status)
	require.Equal(t, wf.HoldStatusConfirmed, confirm(fresh).Status)
	require.Len(t, launcher.launchCalls, 1)
	require.Equal(t, profile.ID, launcher.launchCalls[0].AgentProfileID)
	require.Equal(t, "private-instructions", launcher.launchCalls[0].Prompt)
}

func TestInterruptHoldRequiresCurrentChildBeforeDelivery(t *testing.T) {
	svc, repo := newTestTaskService(t)
	parent, child, session := seedChildTaskWithSession(t, svc, repo, models.TaskSessionStateRunning)
	require.NoError(t, repo.CreateTaskSession(t.Context(), &models.TaskSession{ID: "sender-sess-1", TaskID: parent.ID, State: models.TaskSessionStateRunning}))
	f := newHoldFixture(t)
	_, orch := newMessageTaskHandler(t, svc, repo)
	f.handlers.taskSvc = svc
	f.handlers.sessionLauncher = orch
	f.handlers.SetSendOperationStore(repo)
	ctx := mcpscope.WithPrincipal(t.Context(), mcpscope.Principal{WorkspaceID: parent.WorkspaceID, CallerTaskID: parent.ID, CallerSessionID: "sender-sess-1", Surface: mcpprofile.SurfaceKanbanTask})
	payload := senderPayloadWithMode(child.ID, "@private-instruction", parent.ID, "interrupt")
	payload["operation_id"] = "switch-work"
	send := func() *ws.Message {
		resp, err := f.dispatcher.Dispatch(ctx, makeWSMessage(t, ws.ActionMCPMessageTask, payload))
		require.NoError(t, err)
		return resp
	}
	request := func() string { return "/api/v1/workspaces/ws-1/holds/" + holdIDFrom(t, send()) }
	resolve := func(path string) wf.AssistantHold {
		return holdFromBody(t, f.routes(http.MethodPost, path, http.StatusOK))
	}
	require.Equal(t, wf.HoldStatusCancelled, resolve(request()+"/cancel").Status)
	stale := request()
	require.NotContains(t, string(f.routes(http.MethodGet, "/api/v1/workspaces/ws-1/holds?status=held", http.StatusOK)), "private-instruction")
	require.NoError(t, repo.UpdateTaskSessionState(ctx, session.ID, models.TaskSessionStateWaitingForInput, ""))
	require.Equal(t, wf.HoldStatusFailed, resolve(stale+"/confirm").Status)
	require.Empty(t, orch.interruptCalls)
	require.Zero(t, orch.queue.GetStatus(ctx, session.ID).Count)
	_, err := repo.GetSendOperation(ctx, parent.ID, "sender-sess-1", "switch-work")
	require.ErrorIs(t, err, models.ErrSendOperationNotFound)
	require.NoError(t, repo.UpdateTaskSessionState(ctx, session.ID, models.TaskSessionStateRunning, ""))
	changedPrompt := request()
	f.handlers.SetPromptReferenceResolver(fakePromptReferenceResolver{expansions: []promptservice.PromptReferenceExpansion{{Name: "private-instruction", Content: "New instructions"}}})
	require.Equal(t, wf.HoldStatusFailed, resolve(changedPrompt+"/confirm").Status)
	require.Empty(t, orch.interruptCalls)
	require.Zero(t, orch.queue.GetStatus(ctx, session.ID).Count)
	fresh := request() + "/confirm"
	require.Equal(t, wf.HoldStatusConfirmed, resolve(fresh).Status)
	require.Equal(t, wf.HoldStatusConfirmed, resolve(fresh).Status)
	require.Contains(t, string(send().Payload), "sent")
	require.Len(t, orch.interruptCalls, 1)
	require.Equal(t, 1, orch.queue.GetStatus(ctx, session.ID).Count)
}

func TestClarificationDispatchBindsAskingSession(t *testing.T) {
	svc, repo := newTestTaskService(t)
	parent, child, caller, other := seedParentQuestionScenario(t, svc, repo)
	h, orch := newMessageTaskHandler(t, svc, repo)
	pauser := &recordingClarificationInputPauser{count: 1}
	h.inputPauser = pauser
	d := ws.NewDispatcher()
	h.RegisterHandlers(d)
	ctx := mcpscope.WithPrincipal(t.Context(), mcpscope.Principal{WorkspaceID: parent.WorkspaceID, CallerTaskID: parent.ID, CallerSessionID: caller.ID, Surface: mcpprofile.SurfaceKanbanTask})
	for _, action := range []string{ws.ActionMCPClarificationTimeout, ws.ActionMCPAskParentQuestion, ws.ActionMCPAskUserQuestion} {
		for _, tc := range []struct {
			ctx           context.Context
			task, session string
		}{
			{ctx, child.ID, other.ID}, {ctx, child.ID, caller.ID}, {t.Context(), parent.ID, caller.ID},
		} {
			msg := makeWSMessage(t, action, map[string]any{"session_id": tc.session, "task_id": tc.task})
			resp, err := d.Dispatch(tc.ctx, msg)
			require.NoError(t, err)
			assertWSError(t, resp, ws.ErrorCodeForbidden)
		}
	}
	require.Empty(t, pauser.sessions)
	require.Zero(t, orch.queue.GetStatus(ctx, caller.ID).Count)
	resp, err := d.Dispatch(ctx, makeWSMessage(t, ws.ActionMCPClarificationTimeout, map[string]any{"session_id": caller.ID}))
	require.NoError(t, err)
	require.Equal(t, ws.MessageTypeResponse, resp.Type)
	require.Equal(t, []string{caller.ID}, pauser.sessions)
}
