package models

import (
	"encoding/json"
	"time"

	v1 "github.com/kandev/kandev/pkg/api/v1"
)

// OfficeTaskEditScope binds a board edit to the membership authorized by the run.
type OfficeTaskEditScope struct{ WorkspaceID, ProjectID string }

// LaunchPromptSnapshot distinguishes absent values from empty prompts.
type LaunchPromptSnapshot struct {
	Root    json.RawMessage `json:"root,omitempty"`
	Payload json.RawMessage `json:"payload,omitempty"`
}

type LaunchPromptEdit struct {
	Prompt          string
	Restore         *LaunchPromptSnapshot
	ExpectedVersion string
}

// TaskFieldUpdate retains request presence until the current task row is locked.
type TaskFieldUpdate struct {
	LaunchPrompt        *LaunchPromptEdit
	OfficeEditScope     *OfficeTaskEditScope
	ExpectedWorkspaceID string
	ExpectedUpdatedAt   *time.Time

	ExecutionGrade *string
	Title          *string
	Description    *string
	FlagNote       *string
	Priority       *string
	State          *v1.TaskState
	WorkflowStepID *string
	Position       *int
	ParentID       *string
	AssigneeUserID *string
	Metadata       map[string]interface{}
}

// TaskFieldUpdateResult captures mutation provenance before postcommit reads.
type TaskFieldUpdateResult struct {
	Task                                        *Task
	PriorPrompt                                 *LaunchPromptSnapshot
	LaunchVersion                               string
	PriorTitle, PriorDescription, PriorPriority string
	PriorState                                  v1.TaskState
	PriorWorkflowStepID                         string
	ParentChanged                               bool
}
