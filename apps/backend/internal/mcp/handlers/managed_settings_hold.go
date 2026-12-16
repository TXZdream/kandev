package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"slices"
	"sort"
	"strconv"

	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/settingscatalog"
	"github.com/kandev/kandev/internal/settingscatalog/review"
	wf "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

type managedReader interface {
	ReadManagedSetting(context.Context, settingscatalog.ResourceTarget) (review.State, error)
}

func (h *Handlers) prepareManagedEdit(ctx context.Context, msg *ws.Message, req settingsUpdateRequest) (preparedMCPChange, error) {
	result := preparedMCPChange{ctx: ctx, commit: func() {}}
	p, ok := mcpscope.PrincipalFromContext(ctx)
	if !ok || !holdsInteractiveSurface(p.Surface) {
		return result, nil
	}
	state, err := h.managedState(ctx, req)
	if err != nil {
		result.response, err = settingsAuthorizationError(msg, err, "check settings permissions and current availability")
		return result, err
	}
	fields, err := h.managedFields(req)
	if err != nil {
		result.response, err = ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "invalid settings patch or options", nil)
		return result, err
	}
	if metadataOnly(fields) {
		result.ctx = review.WithState(ctx, state)
		return result, nil
	}
	return h.reviewManagedEdit(ctx, msg, p, state, fields)
}

func (h *Handlers) managedState(ctx context.Context, req settingsUpdateRequest) (review.State, error) {
	reader, ok := h.settingsOperations.(managedReader)
	if !ok {
		return review.State{}, review.ErrChanged
	}
	if err := h.settingsOperations.AuthorizeSettingsMutation(ctx, req.Target, req.Changes); err != nil {
		return review.State{}, err
	}
	state, err := reader.ReadManagedSetting(ctx, req.Target)
	if err != nil || state.Kind != req.Target.ResourceType || state.ID == "" || (req.Target.ResourceID != nil && state.ID != *req.Target.ResourceID) {
		return review.State{}, review.ErrChanged
	}
	return state, nil
}

func (h *Handlers) reviewManagedEdit(ctx context.Context, msg *ws.Message, p mcpscope.Principal, state review.State, fields []wf.HoldObject) (preparedMCPChange, error) {
	result := preparedMCPChange{ctx: ctx, commit: func() {}}
	fingerprint, err := review.Fingerprint(state)
	if err != nil {
		return result, err
	}
	target := wf.HoldObject{Kind: state.Kind, ID: state.ID, Name: state.Name}
	if state.Kind == review.Notification {
		target.Name = ""
	}
	objects := append([]wf.HoldObject{target}, fields...)
	if state.Restart {
		objects = append(objects, wf.HoldObject{Kind: "restart_required", ID: state.ID})
	}
	if held, ok := ctx.Value(holdConfirmedKey{}).(*wf.AssistantHold); ok {
		var saved heldSettingsChange
		if json.Unmarshal(held.Payload, &saved) != nil || saved.Review == nil || *saved.Review != fingerprint || !slices.Equal(held.Affected, objects) {
			result.response, err = ws.NewError(msg.ID, msg.Action, ws.ErrorCodeConflict, "settings changed after preview", nil)
			return result, err
		}
		result.ctx = review.WithState(ctx, state)
		return result, nil
	}
	stored := *msg
	stored.Payload, err = json.Marshal(heldSettingsChange{Request: msg.Payload, Review: &fingerprint})
	if err != nil {
		return result, err
	}
	result.response, err = h.storeAssistantHold(ctx, &stored, p, "Update managed settings", objects)
	return result, err
}

func (h *Handlers) managedFields(req settingsUpdateRequest) ([]wf.HoldObject, error) {
	kind := req.Target.ResourceType
	seen := map[string]bool{}
	fields := make([]wf.HoldObject, 0, len(req.Changes)+len(req.Options))
	for key, raw := range req.Changes {
		field, _, ok := findTargetField(h.settingsRegistry, kind, key)
		if !ok || seen[field.FieldPath] {
			return nil, errors.New("duplicate setting")
		}
		seen[field.FieldPath] = true
		item := wf.HoldObject{Kind: "managed_field", ID: field.FieldPath}
		if kind == review.Storage || kind == review.Runtime || field.FieldPath == settingsEnabledField {
			item.Name = string(raw)
		}
		fields = append(fields, item)
	}
	for key, raw := range req.Options {
		var value *bool
		if kind != review.Storage || (key != "confirm_dedicated_docker" && key != "adopt_go_cache") || json.Unmarshal(raw, &value) != nil || value == nil {
			return nil, errors.New("invalid maintenance option")
		}
		fields = append(fields, wf.HoldObject{Kind: "managed_option", ID: key, Name: strconv.FormatBool(*value)})
	}
	sort.Slice(fields, func(i, j int) bool { return fields[i].ID < fields[j].ID })
	return fields, nil
}
