package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"strings"

	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/prompts/models"
	promptservice "github.com/kandev/kandev/internal/prompts/service"
	wf "github.com/kandev/kandev/internal/workflow/models"
	ws "github.com/kandev/kandev/pkg/websocket"
)

const sharedPromptKind = "shared_prompt"

func isPromptHold(hold *wf.AssistantHold) bool {
	return hold.Action == ws.ActionMCPCreateSharedPrompt || hold.Action == ws.ActionMCPUpdateSharedPrompt ||
		(hold.Action == ws.ActionMCPUpdateSettings && len(hold.Affected) > 0 && hold.Affected[0].Kind == sharedPromptKind)
}

func restorePromptCall(ctx context.Context, hold *wf.AssistantHold) (context.Context, json.RawMessage, error) {
	var call heldSettingsChange
	if json.Unmarshal(hold.Payload, &call) != nil || len(call.Request) == 0 || len(hold.Affected) == 0 {
		return ctx, nil, errors.New("invalid prompt confirmation")
	}
	if hold.Action != ws.ActionMCPCreateSharedPrompt {
		ctx = promptservice.WithAgentPromptRevision(ctx, hold.Affected[0].ID, call.Version)
	}
	return ctx, call.Request, nil
}

func (h *Handlers) holdSharedPrompt(ctx context.Context, msg *ws.Message, p mcpscope.Principal) (*ws.Message, error) {
	if !h.canWriteSharedPrompts(ctx) {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeForbidden, "only organization administrators can edit shared prompts", nil)
	}
	var req sharedPromptWrite
	if msg.ParsePayload(&req) != nil || h.promptReader == nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeValidation, "shared prompt unavailable", nil)
	}
	name, content := strings.TrimSpace(req.Name), strings.TrimSpace(req.Content)
	if name == "" || len(name) > promptservice.MaxPromptNameBytes || content == "" || len(content) > promptservice.MaxPromptContentBytes {
		return h.sharedPromptWriteError(msg, promptservice.ErrInvalidPrompt)
	}
	prompt, err := h.promptReader.GetPromptByName(ctx, name)
	if msg.Action == ws.ActionMCPCreateSharedPrompt {
		if err == nil && prompt != nil {
			return h.sharedPromptWriteError(msg, promptservice.ErrPromptAlreadyExists)
		}
		if errors.Is(err, promptservice.ErrPromptNotFound) {
			err = nil
		}
		prompt = &models.Prompt{ID: name, Name: name}
	}
	if err != nil {
		return h.sharedPromptWriteError(msg, err)
	}
	return h.previewSharedPrompt(ctx, msg, p, prompt, "", true)
}

func (h *Handlers) holdPromptSettings(ctx context.Context, msg *ws.Message, req settingsUpdateRequest) (*ws.Message, error) {
	p, ok := mcpscope.PrincipalFromContext(ctx)
	if !ok || !holdsInteractiveSurface(p.Surface) || req.Target.ResourceType != "prompt" {
		return nil, nil
	}
	if h.settingsOperations.AuthorizeSettingsMutation(ctx, req.Target, req.Changes) != nil {
		return ws.NewError(msg.ID, msg.Action, ws.ErrorCodeForbidden, "only organization administrators can edit shared prompts", nil)
	}
	if ctx.Value(holdConfirmedKey{}) != nil {
		return nil, nil
	}
	if h.promptReader == nil || req.Target.ResourceID == nil {
		return h.sharedPromptWriteError(msg, promptservice.ErrPromptNotFound)
	}
	patch, valid := h.promptPatch(req)
	if !valid {
		return h.sharedPromptWriteError(msg, promptservice.ErrInvalidPrompt)
	}
	prompts, err := h.promptReader.ListPrompts(ctx)
	if err != nil {
		return h.sharedPromptWriteError(msg, err)
	}
	for _, prompt := range prompts {
		if prompt != nil && prompt.ID == *req.Target.ResourceID {
			return h.previewSharedPrompt(ctx, msg, p, prompt, patch.Name, patch.Content != "")
		}
	}
	return h.sharedPromptWriteError(msg, promptservice.ErrPromptNotFound)
}

func (h *Handlers) promptPatch(req settingsUpdateRequest) (sharedPromptWrite, bool) {
	var patch sharedPromptWrite
	for key, value := range req.Changes {
		field, _, found := findTargetField(h.settingsRegistry, "prompt", key)
		var text string
		if !found || json.Unmarshal(value, &text) != nil {
			return patch, false
		}
		text = strings.TrimSpace(text)
		if text == "" {
			return patch, false
		}
		switch field.FieldPath {
		case settingsNameField:
			if patch.Name != "" || len(text) > promptservice.MaxPromptNameBytes {
				return patch, false
			}
			patch.Name = text
		case "content":
			if patch.Content != "" || len(text) > promptservice.MaxPromptContentBytes {
				return patch, false
			}
			patch.Content = text
		default:
			return patch, false
		}
	}
	return patch, len(req.Changes) > 0
}

func (h *Handlers) previewSharedPrompt(ctx context.Context, msg *ws.Message, p mcpscope.Principal, prompt *models.Prompt, name string, content bool) (*ws.Message, error) {
	if prompt == nil {
		return h.sharedPromptWriteError(msg, promptservice.ErrPromptNotFound)
	}
	if prompt.Builtin {
		return h.sharedPromptWriteError(msg, promptservice.ErrBuiltinPrompt)
	}
	if prompt.IsSynced() {
		return h.sharedPromptWriteError(msg, promptservice.ErrPromptSyncManagedForAgent)
	}
	affected := []wf.HoldObject{{Kind: sharedPromptKind, ID: prompt.ID, Name: prompt.Name}}
	if name != "" && name != prompt.Name {
		affected = append(affected, wf.HoldObject{Kind: "prompt_name", ID: name})
	}
	if content {
		affected = append(affected, wf.HoldObject{Kind: "prompt_content", ID: "content"})
	}
	stored := *msg
	payload, err := json.Marshal(heldSettingsChange{Request: msg.Payload, Version: prompt.UpdatedAt})
	if err != nil {
		return nil, err
	}
	stored.Payload = payload
	summary := irreversibleActions[ws.ActionMCPUpdateSharedPrompt]
	if msg.Action == ws.ActionMCPCreateSharedPrompt {
		summary = irreversibleActions[msg.Action]
	}
	return h.storeAssistantHold(ctx, &stored, p, summary, affected)
}
