package models

import (
	"encoding/json"
	"errors"
	"time"
)

// ChangeKind names a reversible mutation recorded in the workspace change
// journal. Each kind has exactly one inverse operation.
type ChangeKind string

const (
	ChangeKindStepCreate  ChangeKind = "workflow_step.create"
	ChangeKindStepUpdate  ChangeKind = "workflow_step.update"
	ChangeKindStepReorder ChangeKind = "workflow_step.reorder"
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
)

// WorkspaceChange is one journaled reversible mutation. Before and After hold
// the resource snapshots the inverse operation needs; ContainerID is the
// workflow that owns the resource.
type WorkspaceChange struct {
	ID          string          `json:"id" db:"id"`
	WorkspaceID string          `json:"workspace_id" db:"workspace_id"`
	ActorUserID string          `json:"actor_user_id" db:"actor_user_id"`
	SessionID   string          `json:"session_id,omitempty" db:"session_id"`
	TaskID      string          `json:"task_id,omitempty" db:"task_id"`
	Source      ChangeSource    `json:"source" db:"source"`
	Kind        ChangeKind      `json:"kind" db:"kind"`
	ContainerID string          `json:"container_id" db:"container_id"`
	ResourceID  string          `json:"resource_id" db:"resource_id"`
	Before      json.RawMessage `json:"before" db:"-"`
	After       json.RawMessage `json:"after" db:"-"`
	Status      ChangeStatus    `json:"status" db:"status"`
	CreatedAt   time.Time       `json:"created_at" db:"created_at"`
	UndoneAt    *time.Time      `json:"undone_at,omitempty" db:"undone_at"`
}

// ChangeConflictError reports an undo blocked by a later change to the same
// resource. Blocking is nil when the resource changed outside the journal.
type ChangeConflictError struct {
	Blocking *WorkspaceChange
}

func (e *ChangeConflictError) Error() string {
	return "the resource changed after this change; undo would overwrite newer work"
}
