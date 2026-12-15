package backendapp

import (
	"context"
	"encoding/json"
	"errors"
	"sort"

	editormodels "github.com/kandev/kandev/internal/editors/models"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	notifications "github.com/kandev/kandev/internal/notifications/controller"
	"github.com/kandev/kandev/internal/notifications/dto"
	"github.com/kandev/kandev/internal/settingscatalog"
	"github.com/kandev/kandev/internal/settingscatalog/review"
	utilitymodels "github.com/kandev/kandev/internal/utility/models"
	wf "github.com/kandev/kandev/internal/workflow/models"
)

func (s *settingsOperations) ReadManagedSetting(ctx context.Context, target settingscatalog.ResourceTarget) (review.State, error) {
	state := review.State{Kind: target.ResourceType, ID: requireResourceTarget(target)}
	if err := s.requireDomainDependency(target.ResourceType); err != nil {
		return state, err
	}
	if state.Kind == review.Storage {
		state.ID = review.Storage
		current, err := s.deps.storage.GetSettings(ctx)
		if err != nil {
			return state, err
		}
		state.Digest, err = review.Fingerprint(current)
		return state, err
	}
	if state.ID == "" {
		return state, review.ErrChanged
	}
	if state.Kind == review.Runtime {
		return s.flagReview(ctx, state)
	}
	value, err := s.managedObject(ctx, state.Kind, state.ID)
	if err != nil {
		return state, err
	}
	state.Name, state.Description = metadataValues(value)
	switch row := value.(type) {
	case *utilitymodels.UtilityAgent:
		state.Version = row.UpdatedAt
	case *editormodels.Editor:
		state.Version = row.UpdatedAt
	case dto.NotificationProviderDTO:
		state.Version = row.Version
		state.Owner = notifications.CallerUserID(ctx)
		sort.Strings(row.Events)
	}
	if state.Version.IsZero() {
		return state, review.ErrChanged
	}
	state.Digest, err = review.Fingerprint(value)
	return state, err
}

func (s *settingsOperations) flagReview(ctx context.Context, state review.State) (review.State, error) {
	states, err := s.deps.runtimeFlags.ListStates(ctx)
	if err != nil {
		return state, err
	}
	for _, flag := range states {
		if flag.Key != state.ID {
			continue
		}
		if flag.EnvLocked || !flag.Mutable {
			return state, errors.New("runtime override is locked")
		}
		state.Override = flag.OverrideValue
		state.Restart = flag.RestartRequired
		state.Digest, err = review.Fingerprint(flag)
		return state, err
	}
	return state, review.ErrChanged
}

func (s *settingsOperations) managedObject(ctx context.Context, kind, id string) (any, error) {
	switch kind {
	case review.Utility:
		row, err := s.deps.utility.GetAgentByID(ctx, id)
		if err != nil {
			return nil, err
		}
		if row == nil || row.ID != id {
			return nil, review.ErrChanged
		}
		return row, nil
	case review.Editor:
		return s.readEditor(ctx, id)
	case review.Notification:
		return s.deps.notifications.ProviderForReview(ctx, id)
	}
	return nil, review.ErrChanged
}

func metadataValues(value any) (string, string) {
	switch row := value.(type) {
	case *utilitymodels.UtilityAgent:
		return row.Name, row.Description
	case *editormodels.Editor:
		return row.Name, ""
	case dto.NotificationProviderDTO:
		return row.Name, ""
	}
	return "", ""
}

func (s *settingsOperations) managedWrite(ctx context.Context, state review.State, patch, options map[string]json.RawMessage) (any, error) {
	switch state.Kind {
	case review.Utility:
		return s.updateUtilityAgent(ctx, state.ID, patch)
	case review.Editor:
		return s.updateEditor(ctx, state.ID, patch)
	case review.Notification:
		if state.Owner != notifications.CallerUserID(ctx) {
			return nil, review.ErrChanged
		}
		return s.updateNotificationProvider(ctx, state.ID, patch)
	case review.Storage:
		return s.updateStorageSettings(ctx, patch, options)
	case review.Runtime:
		return s.updateRuntimeFlag(ctx, state.ID, patch)
	}
	return nil, review.ErrChanged
}

func (s *settingsOperations) applyManagedPatch(ctx context.Context, state review.State, target settingscatalog.ResourceTarget, patch, options map[string]json.RawMessage) (any, error) {
	p, ok := mcpscope.PrincipalFromContext(ctx)
	if !ok || p.WorkspaceID == "" || state.Kind != target.ResourceType || (state.Kind != review.Storage && state.ID != requireResourceTarget(target)) {
		return nil, review.ErrChanged
	}
	metadata := metadataPatch(state.Kind, patch)
	if metadata && s.deps.workflow == nil {
		return nil, errors.New("change history unavailable")
	}
	updated, err := s.managedWrite(ctx, state, patch, options)
	if err != nil {
		return nil, err
	}
	if metadata {
		s.recordManagedMetadata(ctx, p.WorkspaceID, state, updated)
	}
	return map[string]any{"source": state.Kind, "target": target, "accepted_fields": changePaths(patch)}, nil
}

const managedNameField = "name"

func metadataPatch(kind string, patch map[string]json.RawMessage) bool {
	for key := range patch {
		if key != managedNameField && (kind != review.Utility || key != "description") {
			return false
		}
	}
	return len(patch) > 0
}

type managedMetadata struct {
	Kind        string  `json:"kind"`
	Owner       string  `json:"owner,omitempty"`
	Name        *string `json:"name,omitempty"`
	Description *string `json:"description,omitempty"`
}

func (s *settingsOperations) registerManagedInverse() {
	if s.deps.workflow == nil {
		return
	}
	s.deps.workflow.RegisterChangeInverse(wf.ChangeKindManagedMetadata, s.undoManagedMetadata)
	s.deps.workflow.RegisterChangeInverse(wf.ChangeKindNotificationName, s.undoManagedMetadata)
}

func (s *settingsOperations) recordManagedMetadata(ctx context.Context, workspace string, state review.State, value any) {
	name, description := metadataValues(value)
	before := managedMetadata{Kind: state.Kind, Owner: state.Owner}
	after := before
	if name != state.Name {
		before.Name, after.Name = &state.Name, &name
	}
	if description != state.Description {
		before.Description, after.Description = &state.Description, &description
	}
	if before.Name == nil && before.Description == nil {
		return
	}
	kind := wf.ChangeKindManagedMetadata
	if state.Kind == review.Notification {
		kind = wf.ChangeKindNotificationName
	}
	s.deps.workflow.RecordResourceChange(ctx, wf.ResourceChange{Kind: kind, WorkspaceID: workspace, ContainerID: workspace, ResourceID: state.ID, Before: before, After: after})
}

func (s *settingsOperations) undoManagedMetadata(ctx context.Context, c *wf.WorkspaceChange) error {
	var before, after managedMetadata
	if c.WorkspaceID != c.ContainerID || json.Unmarshal(c.Before, &before) != nil || json.Unmarshal(c.After, &after) != nil || before.Kind != after.Kind {
		return wf.ErrChangeNotFound
	}
	target := settingscatalog.ResourceTarget{ResourceType: after.Kind, ResourceID: &c.ResourceID}
	patch := map[string]json.RawMessage{}
	if before.Name != nil {
		patch[managedNameField], _ = json.Marshal(*before.Name)
	}
	if before.Description != nil {
		patch["description"], _ = json.Marshal(*before.Description)
	}
	if !metadataPatch(after.Kind, patch) {
		return wf.ErrChangeNotFound
	}
	if err := s.authorizeSettingsMutation(ctx, target, patch); err != nil {
		return err
	}
	current, err := s.ReadManagedSetting(ctx, target)
	if err != nil {
		return err
	}
	if !after.matches(current) {
		return wf.ErrChangeResourceChanged
	}
	_, err = s.managedWrite(review.WithState(ctx, current), current, patch, nil)
	if errors.Is(err, review.ErrChanged) {
		return wf.ErrChangeResourceChanged
	}
	return err
}

func (m managedMetadata) matches(state review.State) bool {
	return m.Owner == state.Owner && (m.Name == nil || *m.Name == state.Name) && (m.Description == nil || *m.Description == state.Description)
}
