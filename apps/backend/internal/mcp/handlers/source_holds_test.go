package handlers

import (
	"context"

	"os"
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/require"

	mcpprofile "github.com/kandev/kandev/internal/mcp/profile"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/task/models"
	wfmodels "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

func TestSourceHoldBindsCallerAndCanonicalFolder(t *testing.T) {
	ctx := context.Background()
	svc, repo, parent, child := newWorkspaceSourceAuthorizationFixture(t)
	require.NoError(t, repo.CreateTaskSession(ctx, &models.TaskSession{ID: "source-session", TaskID: parent.ID}))
	f := newHoldFixture(t)
	f.handlers.taskSvc = svc
	f.handlers.sessionRepo = repo
	principal := mcpscope.Principal{WorkspaceID: parent.WorkspaceID, CallerTaskID: parent.ID, CallerSessionID: "source-session", Surface: mcpprofile.SurfaceKanbanTask}
	folder := t.TempDir()
	link := filepath.Join(t.TempDir(), "docs")
	require.NoError(t, os.Symlink(folder, link))
	send := func(p mcpscope.Principal) *ws.Message {
		resp, err := f.dispatcher.Dispatch(mcpscope.WithPrincipal(ctx, p), makeWSMessage(t, ws.ActionMCPAddWorkspaceSources, map[string]any{
			"caller_task_id": parent.ID, "caller_session_id": "source-session", "task_id": child.ID,
			"sources": []any{map[string]any{"kind": "folder", "local_path": link, "display_name": "manual"}},
		}))
		require.NoError(t, err)
		return resp
	}
	id := holdIDFrom(t, send(principal))
	folders, err := repo.ListTaskWorkspaceFolders(ctx, child.ID)
	require.NoError(t, err)
	require.Empty(t, folders)
	forged := principal
	forged.CallerSessionID = "another-session"
	assertWSError(t, send(forged), ws.ErrorCodeForbidden)
	require.NoError(t, os.Remove(link))
	require.NoError(t, os.Symlink(t.TempDir(), link))
	failed, err := f.handlers.ConfirmHold(ctx, parent.WorkspaceID, id)
	require.NoError(t, err)
	require.Equal(t, wfmodels.HoldStatusFailed, failed.Status)
	folders, err = repo.ListTaskWorkspaceFolders(ctx, child.ID)
	require.NoError(t, err)
	require.Empty(t, folders)
	confirmed, err := f.handlers.ConfirmHold(ctx, parent.WorkspaceID, holdIDFrom(t, send(principal)))
	require.NoError(t, err)
	require.Equal(t, wfmodels.HoldStatusConfirmed, confirmed.Status)
	folders, err = repo.ListTaskWorkspaceFolders(ctx, child.ID)
	require.NoError(t, err)
	require.Len(t, folders, 1)
	require.Equal(t, "manual", folders[0].DisplayName)
}

func TestBranchSourceHoldRejectsScopeChangesAndHidesCredentials(t *testing.T) {
	svc, repo, parent, child := newWorkspaceSourceAuthorizationFixture(t)
	ctx := context.Background()
	require.NoError(t, repo.CreateTaskSession(ctx, &models.TaskSession{ID: "branch-session", TaskID: parent.ID}))
	f := newHoldFixture(t)
	f.handlers.taskSvc = svc
	f.handlers.sessionRepo = repo
	ctx = mcpscope.WithPrincipal(ctx, mcpscope.Principal{WorkspaceID: parent.WorkspaceID, CallerTaskID: parent.ID, CallerSessionID: "branch-session", Surface: mcpprofile.SurfaceKanbanTask})
	send := func(id, url string) *ws.Message {
		response, err := f.dispatcher.Dispatch(ctx, makeWSMessage(t, ws.ActionMCPAddBranchToTask, map[string]string{"task_id": id, "github_url": url, "checkout_branch": "feature/notes"}))
		require.NoError(t, err)
		return response
	}
	assertWSError(t, send(child.ID, ""), ws.ErrorCodeForbidden)
	resp := send(parent.ID, "https://key:private-token@github.com/acme/docs.git")
	require.NotContains(t, string(resp.Payload), "private-token")
	assertWSError(t, resp, ws.ErrorCodeValidation)
	holdID := holdIDFrom(t, send(parent.ID, ""))
	held, err := f.handlers.workflowSvc.GetHold(ctx, holdID)
	require.NoError(t, err)
	require.Equal(t, parent.ID, held.Affected[0].ID)
	require.Equal(t, "repository-sources", held.Affected[1].ID)
	rows, err := svc.ListTaskRepositories(ctx, parent.ID)
	require.NoError(t, err)
	require.Len(t, rows, 1)
	_, err = repo.DB().ExecContext(ctx, "UPDATE repositories SET default_branch='trunk',updated_at=CURRENT_TIMESTAMP WHERE id='repository-sources'")
	require.NoError(t, err)
	failed, err := f.handlers.ConfirmHold(ctx, parent.WorkspaceID, holdID)
	require.NoError(t, err)
	require.Equal(t, wfmodels.HoldStatusFailed, failed.Status)
	rows, err = svc.ListTaskRepositories(ctx, parent.ID)
	require.NoError(t, err)
	require.Len(t, rows, 1)

	cancelled, err := f.handlers.CancelHold(ctx, parent.WorkspaceID, holdIDFrom(t, send(parent.ID, "")))
	require.NoError(t, err)
	require.Equal(t, wfmodels.HoldStatusCancelled, cancelled.Status)
	confirmed, err := f.handlers.ConfirmHold(ctx, parent.WorkspaceID, holdIDFrom(t, send(parent.ID, "")))
	require.NoError(t, err)
	require.Equal(t, wfmodels.HoldStatusConfirmed, confirmed.Status)
	rows, err = svc.ListTaskRepositories(ctx, parent.ID)
	require.NoError(t, err)
	require.Len(t, rows, 2)
	require.Equal(t, "feature/notes", rows[1].CheckoutBranch)
}
