package handlers

import (
	"context"
	"encoding/json"
	"testing"

	mcpprofile "github.com/kandev/kandev/internal/mcp/profile"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/task/models"
	wf "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
	"github.com/stretchr/testify/require"
)

func TestReviewAutomationHold(t *testing.T) {
	for _, action := range []string{ws.ActionMCPUpdateTaskChangeRequestAutomation, ws.ActionMCPUpdateTaskPRAutomation, ws.ActionMCPUpdateTaskMRAutomation} {
		t.Run(action, func(t *testing.T) {
			ctx := context.Background()
			svc, repo, caller, _ := newWorkspaceSourceAuthorizationFixture(t)
			require.NoError(t, repo.CreateTaskSession(ctx, &models.TaskSession{ID: "review-session", TaskID: caller.ID}))
			p := mcpscope.Principal{WorkspaceID: caller.WorkspaceID, CallerTaskID: caller.ID, CallerSessionID: "review-session", Surface: mcpprofile.SurfaceKanbanTask}
			f := newHoldFixture(t)
			f.handlers.taskSvc = svc
			f.handlers.sessionRepo = repo
			pr, mr, common := &recordingTaskPRAutomationService{}, &recordingTaskMRAutomationService{}, &taskChangeRequestAutomationRecorder{}
			f.handlers.SetTaskPRAutomationService(pr)
			f.handlers.SetTaskMRAutomationService(mr)
			f.handlers.SetTaskChangeRequestAutomationService(common)
			reader := &taskChangeRequestReadRecorder{}
			f.handlers.SetTaskChangeRequestReadService(reader)
			repoID := "repo"
			off := false
			prompt := "private-old"
			for _, provider := range []string{"github", "gitlab"} {
				reader.result.ProviderSettings = append(reader.result.ProviderSettings, TaskChangeRequestProviderSettings{Provider: provider, Available: true, Status: TaskChangeRequestProviderStatusAvailable, AutoFixPromptOverride: &prompt})
				reader.result.ChangeRequests = append(reader.result.ChangeRequests, TaskChangeRequest{Provider: provider, RepositoryID: &repoID, ProviderRepositoryID: repoID, ProviderProjectPath: "team/project", Number: 42, HeadSHA: "old", IdentityStatus: TaskChangeRequestIdentityResolved, Automation: &TaskChangeRequestAutomation{AutoFixEnabled: &off, AutoMergeEnabled: &off, PromptOnMerged: &off, PromptOnClosed: &off, PromptOnReviewRequested: &off}})
			}
			args := map[string]any{"task_id": caller.ID, "auto_merge_enabled": true, "auto_fix_prompt_override": "private-new"}
			if action == ws.ActionMCPUpdateTaskChangeRequestAutomation {
				delete(args, "task_id")
				args = map[string]any{"target": map[string]any{"scope": "task", "providers": []string{"github", "gitlab"}}, "patch": args}
			}
			send := func() *ws.Message {
				r, e := f.dispatcher.Dispatch(mcpscope.WithPrincipal(ctx, p), makeWSMessage(t, action, args))
				require.NoError(t, e)
				return r
			}
			id := holdIDFrom(t, send())
			held, err := f.handlers.workflowSvc.GetHold(ctx, id)
			require.NoError(t, err)
			raw, err := json.Marshal(held)
			require.NoError(t, err)
			require.NotContains(t, string(raw), "private-")
			require.Contains(t, string(raw), "42")
			require.Contains(t, string(raw), "auto_merge_enabled")
			require.Zero(t, pr.calls+mr.calls+common.called)
			_, err = f.handlers.CancelHold(ctx, p.WorkspaceID, id)
			require.NoError(t, err)
			for _, change := range []func(){func() { off = true }, func() {
				reader.result.ChangeRequests[0].HeadSHA = "new"
				reader.result.ChangeRequests[1].HeadSHA = "new"
			}, func() { prompt = "private-manual" }} {
				id = holdIDFrom(t, send())
				change()
				result, err := f.handlers.ConfirmHold(ctx, p.WorkspaceID, id)
				require.NoError(t, err)
				require.Equal(t, wf.HoldStatusFailed, result.Status)
				require.Zero(t, pr.calls+mr.calls+common.called)
			}
			id = holdIDFrom(t, send())
			for range 2 {
				result, err := f.handlers.ConfirmHold(ctx, p.WorkspaceID, id)
				require.NoError(t, err)
				require.Equal(t, wf.HoldStatusConfirmed, result.Status, result.Error)
			}
			require.Equal(t, 1, pr.calls+mr.calls+common.called)
			for _, call := range f.queue.calls {
				require.NotContains(t, call.Content, "private-")
			}
		})
	}
}
