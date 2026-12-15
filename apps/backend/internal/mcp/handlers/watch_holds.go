package handlers

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"slices"
	"sort"

	"github.com/kandev/kandev/internal/integrations/watchguard"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/settingscatalog"
	wf "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

type integrationSettingsReader interface {
	ReadIntegrationForConfirmation(context.Context, settingscatalog.ResourceTarget) (any, error)
}

type heldWatch struct {
	Request json.RawMessage
	Digest  [32]byte
}

type watchDigestKey struct{}

func watchResource(kind string) bool {
	switch kind {
	case "jira_issue_watch", "linear_issue_watch", "sentry_issue_watch", "github_issue_watch", "github_review_watch", "gitlab_issue_watch", "gitlab_review_watch":
		return true
	}
	return false
}

func isWatchHold(hold *wf.AssistantHold) bool {
	return hold.Action == ws.ActionMCPUpdateSettings && len(hold.Affected) > 0 && watchResource(hold.Affected[0].Kind)
}

func restoreWatch(ctx context.Context, hold *wf.AssistantHold) (context.Context, json.RawMessage, error) {
	var call heldWatch
	if json.Unmarshal(hold.Payload, &call) != nil || len(call.Request) == 0 {
		return ctx, nil, watchguard.ErrWatchChanged
	}
	return context.WithValue(ctx, watchDigestKey{}, call.Digest), call.Request, nil
}

func (h *Handlers) prepareWatchEdit(ctx context.Context, msg *ws.Message, req settingsUpdateRequest) (preparedMCPChange, error) {
	result := preparedMCPChange{ctx: ctx, commit: func() {}}
	p, ok := mcpscope.PrincipalFromContext(ctx)
	if !ok || !holdsInteractiveSurface(p.Surface) {
		return result, nil
	}
	version, digest, err := h.watchState(ctx, p.WorkspaceID, req)
	if err != nil {
		result.response, err = ws.NewError(msg.ID, msg.Action, ws.ErrorCodeForbidden, "check workspace management permission and the selected watch", nil)
		return result, err
	}
	fields, err := h.watchFields(req)
	if err != nil {
		result.response, err = ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "invalid watch settings", nil)
		return result, err
	}
	objects := append([]wf.HoldObject{{Kind: version.Kind, ID: version.ID}}, fields...)
	if hold, ok := ctx.Value(holdConfirmedKey{}).(*wf.AssistantHold); ok {
		if digest != ctx.Value(watchDigestKey{}) || !slices.Equal(hold.Affected, objects) {
			result.response, err = ws.NewError(msg.ID, msg.Action, ws.ErrorCodeConflict, "watch changed since preview", nil)
			return result, err
		}
		result.ctx = watchguard.WithVersion(ctx, version)
		return result, nil
	}
	stored := *msg
	stored.Payload, err = json.Marshal(heldWatch{Request: msg.Payload, Digest: digest})
	if err != nil {
		return result, err
	}
	result.response, err = h.storeAssistantHold(ctx, &stored, p, "Update integration watch", objects)
	return result, err
}

func (h *Handlers) watchState(ctx context.Context, workspace string, req settingsUpdateRequest) (watchguard.Version, [32]byte, error) {
	var version watchguard.Version
	var digest [32]byte
	reader, ok := h.settingsOperations.(integrationSettingsReader)
	target := req.Target
	if !ok || workspace == "" || target.WorkspaceID == nil || *target.WorkspaceID != workspace || target.ResourceID == nil || len(req.Options) != 0 {
		return version, digest, watchguard.ErrWatchChanged
	}
	if err := h.settingsOperations.AuthorizeSettingsMutation(ctx, target, req.Changes); err != nil {
		return version, digest, err
	}
	value, err := reader.ReadIntegrationForConfirmation(ctx, target)
	if err != nil {
		return version, digest, err
	}
	version = watchguard.Version{Kind: target.ResourceType, ID: *target.ResourceID, WorkspaceID: workspace}
	digest, err = watchDigest(value, &version)
	return version, digest, err
}

// Poll timestamps advance without changing the approved configuration. Bind
// the actual write to the fresh row version after checking the configuration.
func watchDigest(value any, version *watchguard.Version) ([32]byte, error) {
	var empty [32]byte
	encoded, err := json.Marshal(value)
	if err != nil {
		return empty, err
	}
	var fields map[string]json.RawMessage
	if json.Unmarshal(encoded, &fields) != nil {
		return empty, watchguard.ErrWatchChanged
	}
	const watchWorkspaceKey = "workspace_id"
	workspace, updated := watchWorkspaceKey, "updated_at"
	if fields[workspace] == nil {
		workspace, updated = "workspaceId", "updatedAt"
	}
	var id, wsID string
	if json.Unmarshal(fields["id"], &id) != nil || json.Unmarshal(fields[workspace], &wsID) != nil || version.ID != id || version.WorkspaceID != wsID ||
		json.Unmarshal(fields[updated], &version.UpdatedAt) != nil || version.UpdatedAt.IsZero() {
		return empty, watchguard.ErrWatchChanged
	}
	for _, key := range []string{updated, "last_polled_at", "lastPolledAt", "last_error", "lastError", "last_error_at", "lastErrorAt"} {
		delete(fields, key)
	}
	raw, err := json.Marshal(fields)
	return sha256.Sum256(raw), err
}

func (h *Handlers) watchFields(req settingsUpdateRequest) ([]wf.HoldObject, error) {
	seen := map[string]bool{}
	fields := make([]wf.HoldObject, 0, len(req.Changes))
	for key, raw := range req.Changes {
		field, _, ok := findTargetField(h.settingsRegistry, req.Target.ResourceType, key)
		if !ok || seen[field.FieldPath] {
			return nil, errors.New("invalid watch field")
		}
		seen[field.FieldPath] = true
		item := wf.HoldObject{Kind: "watch_field", ID: field.FieldPath}
		switch field.FieldPath {
		case settingsEnabledField:
			var enabled bool
			if err := json.Unmarshal(raw, &enabled); err != nil {
				return nil, err
			}
			item.Name = automationState(enabled)
		case "cleanup_policy":
			if json.Unmarshal(raw, &item.Name) != nil || !slices.Contains([]string{"always", "auto", "never"}, item.Name) {
				return nil, errors.New("invalid cleanup policy")
			}
		}
		fields = append(fields, item)
	}
	sort.Slice(fields, func(i, j int) bool { return fields[i].ID < fields[j].ID })
	return fields, nil
}
