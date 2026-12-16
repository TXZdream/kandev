package models

import (
	"context"
	"encoding/json"
	"errors"
	"time"
)

// ChangeListOptions scopes workspace history to one conversation when requested.
type ChangeListOptions struct {
	SessionID string
	Limit     int
}

// ChangeKind names a reversible mutation recorded in the workspace change
// journal. Each kind has exactly one inverse operation.
type ChangeKind string

const (
	ChangeKindCanvasState        ChangeKind = "canvas.state"
	ChangeKindReviewPublish      ChangeKind = "task_review.publish"
	ChangeKindPlanWrite          ChangeKind = "task_plan.write"
	ChangeKindWalkthroughWrite   ChangeKind = "walkthrough.write"
	ChangeKindDocumentWrite      ChangeKind = "task_document.write"
	ChangeKindAgentMCP           ChangeKind = "agent.supports_mcp"
	ChangeKindManagedMetadata    ChangeKind = "settings.metadata"
	ChangeKindNotificationName   ChangeKind = "notification.name"
	ChangeKindGitHubPresets      ChangeKind = "github.presets"
	ChangeKindIntegrationDefault ChangeKind = "integration.default"
	ChangeKindPreferences        ChangeKind = "user_settings.update"
	ChangeKindRepositorySet      ChangeKind = "repository_set.update"
	ChangeKindRepositoryBase     ChangeKind = "task_repository.base"
	ChangeKindWorkflowUpdate     ChangeKind = "workflow.update"
	ChangeKindStepCreate         ChangeKind = "workflow_step.create"
	ChangeKindStepUpdate         ChangeKind = "workflow_step.update"
	ChangeKindStepReorder        ChangeKind = "workflow_step.reorder"
	ChangeKindMCPEnabled         ChangeKind = "agent_profile_mcp.enabled"
	ChangeKindAgentProfile       ChangeKind = "agent_profile.update"
	ChangeKindTaskDependency     ChangeKind = "task.dependency"
	ChangeKindTaskUpdate         ChangeKind = "task.update"
	ChangeKindTaskStage          ChangeKind = "task.stage"
	// ChangeKindTaskWorkflow moves a task to another workflow. The task
	// service applies its inverse.
	ChangeKindTaskWorkflow ChangeKind = "task.workflow"
	// ChangeKindWorkspaceDefaults changes a workspace's default agent. The
	// workspace service registers the inverse.
	ChangeKindWorkspaceDefaults ChangeKind = "workspace.defaults"
)

// ChangeStatus is the lifecycle of a journaled change.
type ChangeStatus string

const (
	ChangeStatusApplied ChangeStatus = "applied"
	ChangeStatusUndone  ChangeStatus = "undone"
)

// ChangeSource records which entry point produced a change.
type ChangeSource string

const (
	ChangeSourceAssistant ChangeSource = "assistant"
	ChangeSourceUser      ChangeSource = "user"
)

var (
	// ErrChangeNotFound reports a missing or invisible change.
	ErrChangeNotFound = errors.New("workspace change not found")
	// ErrChangeNotUndoable reports a change that was already undone.
	ErrChangeNotUndoable = errors.New("workspace change was already undone")
	// ErrChangeResourceChanged reports a resource that no longer matches the
	// change's after snapshot, so its inverse would overwrite newer work.
	ErrChangeResourceChanged = errors.New("resource changed since the journaled change")
)

// WorkspaceChange is one journaled reversible mutation. Before and After hold
// the resource snapshots the inverse operation needs; ContainerID is the
// workflow that owns the resource.
type WorkspaceChange struct {
	ID             string          `json:"id" db:"id"`
	WorkspaceID    string          `json:"workspace_id" db:"workspace_id"`
	ActorUserID    string          `json:"actor_user_id" db:"actor_user_id"`
	SessionID      string          `json:"session_id,omitempty" db:"session_id"`
	TaskID         string          `json:"task_id,omitempty" db:"task_id"`
	Source         ChangeSource    `json:"source" db:"source"`
	Kind           ChangeKind      `json:"kind" db:"kind"`
	ContainerID    string          `json:"container_id" db:"container_id"`
	ResourceID     string          `json:"resource_id" db:"resource_id"`
	Before         json.RawMessage `json:"before" db:"-"`
	After          json.RawMessage `json:"after" db:"-"`
	Status         ChangeStatus    `json:"status" db:"status"`
	CreatedAt      time.Time       `json:"created_at" db:"created_at"`
	UndoneAt       *time.Time      `json:"undone_at,omitempty" db:"undone_at"`
	ApplyEffective bool            `json:"apply_effective,omitempty" db:"apply_effective"`
	// Session application follows the current runtime. A new runtime starts
	// sessions from persisted workflow settings.
	Applying    bool `json:"applying,omitempty" db:"-"`
	ApplyFailed bool `json:"apply_failed,omitempty" db:"-"`
}

// ChangeConflictError reports an undo blocked by a later change to the same
// resource. Blocking is nil when the resource changed outside the journal.
type ChangeConflictError struct {
	Blocking *WorkspaceChange
}

func (e *ChangeConflictError) Error() string {
	return "the resource changed after this change; undo would overwrite newer work"
}

// ResourceChange describes a committed reversible mutation to journal.
type ResourceChange struct {
	WorkspaceID string
	Kind        ChangeKind
	ContainerID string
	ResourceID  string
	// SessionID routes the receipt to a conversation when the change was made
	// outside one, such as from a card the assistant rendered.
	SessionID string
	Before    any
	After     any
}

type journalContextKey struct{}

// WithoutJournal marks mutations performed by an undo so they do not record
// new changes; the undone change carries the history.
func WithoutJournal(ctx context.Context) context.Context {
	return context.WithValue(ctx, journalContextKey{}, true)
}

// JournalDisabled reports whether the context belongs to an undo.
func JournalDisabled(ctx context.Context) bool {
	disabled, _ := ctx.Value(journalContextKey{}).(bool)
	return disabled
}

// Private snapshots are available to inverses but excluded from public receipts.
func (c WorkspaceChange) MarshalJSON() ([]byte, error) {
	type publicChange WorkspaceChange
	if c.Kind == ChangeKindGitHubPresets || c.Kind == ChangeKindNotificationName {
		c.Before = nil
		c.After = nil
	}
	if c.Kind == ChangeKindTaskUpdate {
		c.Before = publicTaskEdit(c.Before)
		c.After = publicTaskEdit(c.After)
	}
	switch c.Kind {
	case ChangeKindReviewPublish, ChangeKindCanvasState:
		c.Before = nil
	case ChangeKindPlanWrite, ChangeKindWalkthroughWrite, ChangeKindDocumentWrite:
		c.Before = nil
		var summary struct {
			Title   string `json:"title"`
			Created bool   `json:"created"`
		}
		if err := json.Unmarshal(c.After, &summary); err != nil {
			return nil, err
		}
		c.After, _ = json.Marshal(summary)
	}
	return json.Marshal(publicChange(c))
}

// Keep the private launch prompt and its version out of history and events.
func publicTaskEdit(raw json.RawMessage) json.RawMessage {
	var fields map[string]json.RawMessage
	if json.Unmarshal(raw, &fields) != nil {
		return nil
	}
	delete(fields, "prior_prompt")
	if _, ok := fields["launch_version"]; ok {
		delete(fields, "launch_version")
		fields["launch_prompt_changed"] = json.RawMessage("true")
	}
	data, _ := json.Marshal(fields)
	return data
}
