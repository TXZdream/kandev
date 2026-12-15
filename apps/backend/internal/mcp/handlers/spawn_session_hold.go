package handlers

import (
	"context"
	"encoding/json"
	"slices"
	"strings"
	"time"

	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/task/models"
	wf "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

type heldSpawn struct {
	spawnSessionRequest
	OriginIncarnation string
	ProfileVersion    time.Time
	WorkflowID        string
}

func (h *Handlers) reviewSpawn(ctx context.Context, msg *ws.Message, req spawnSessionRequest, spawner *models.TaskSession, profileID string) (string, *ws.Message, error) {
	p, ok := mcpscope.PrincipalFromContext(ctx)
	if !ok || !holdsInteractiveSurface(p.Surface) {
		return profileID, nil, nil
	}
	if spawner == nil || spawner.QueueIncarnationID == "" || h.taskSvc.AuthorizeTaskPromptScope(ctx, req.TaskID) != nil {
		return "", wsError(msg.ID, msg.Action, ws.ErrorCodeForbidden, "Starting an agent requires permission to message this task."), nil
	}
	task, err := h.taskSvc.GetTask(ctx, req.TaskID)
	if err != nil || task == nil || task.WorkspaceID != p.WorkspaceID {
		return "", wsError(msg.ID, msg.Action, ws.ErrorCodeNotFound, "The target task is unavailable in this workspace."), nil
	}
	if profileID == "" {
		profileID, _, err = h.resolveMCPFinalAgentProfile(ctx, task, "", false)
	}
	if err != nil || profileID == "" || h.agentSettingsCtrl == nil {
		return "", wsError(msg.ID, msg.Action, ws.ErrorCodeValidation, "Choose an available agent profile for the new session."), nil
	}
	name, version, err := h.agentSettingsCtrl.ProfilePreview(ctx, p.WorkspaceID, profileID)
	if err != nil {
		return "", wsError(msg.ID, msg.Action, ws.ErrorCodeNotFound, "The agent profile is unavailable."), nil
	}
	affected := []wf.HoldObject{{Kind: "task", ID: task.ID, Name: task.Title}, {Kind: agentProfileResource, ID: profileID, Name: name}}
	if label := strings.TrimSpace(req.Name); label != "" {
		affected = append(affected, wf.HoldObject{Kind: "session_name", ID: task.ID, Name: label})
	}
	call := heldSpawn{spawnSessionRequest: req, OriginIncarnation: spawner.QueueIncarnationID, ProfileVersion: version, WorkflowID: task.WorkflowID}
	return h.confirmOrStoreSpawn(ctx, msg, p, call, affected, profileID)
}

// Extra sessions use an explicit profile and preserve the workflow binding.
// A normal end-of-turn stage transition can precede the user's decision.
func (h *Handlers) confirmOrStoreSpawn(ctx context.Context, msg *ws.Message, p mcpscope.Principal, call heldSpawn, affected []wf.HoldObject, profileID string) (string, *ws.Message, error) {
	if hold, _ := ctx.Value(holdConfirmedKey{}).(*wf.AssistantHold); hold != nil {
		if !call.matches(hold, affected) {
			return "", wsError(msg.ID, msg.Action, ws.ErrorCodeConflict, "The task, calling session or agent profile changed. Review the launch again."), nil
		}
		return profileID, nil, nil
	}
	stored := *msg
	var err error
	stored.Payload, err = json.Marshal(call)
	if err != nil {
		return "", nil, err
	}
	response, err := h.storeAssistantHold(ctx, &stored, p, irreversibleActions[msg.Action], affected)
	return "", response, err
}

func (current heldSpawn) matches(hold *wf.AssistantHold, affected []wf.HoldObject) bool {
	var saved heldSpawn
	return json.Unmarshal(hold.Payload, &saved) == nil && saved.OriginIncarnation == current.OriginIncarnation &&
		saved.WorkflowID == current.WorkflowID && saved.ProfileVersion.Equal(current.ProfileVersion) && slices.Equal(hold.Affected, affected)
}
