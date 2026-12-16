package models

import (
	"encoding/json"
	"errors"
	"time"
)

// HoldStatus is the lifecycle of an assistant action held for confirmation.
// held -> executing -> confirmed|failed, or held -> cancelled.
type HoldStatus string

const (
	HoldStatusHeld      HoldStatus = "held"
	HoldStatusExecuting HoldStatus = "executing"
	HoldStatusConfirmed HoldStatus = "confirmed"
	HoldStatusFailed    HoldStatus = "failed"
	HoldStatusCancelled HoldStatus = "cancelled"
)

// ErrHoldNotFound reports a missing or invisible hold.
var ErrHoldNotFound = errors.New("assistant hold not found")

// ErrHoldDecisionForbidden preserves an open hold for an authorized participant.
var ErrHoldDecisionForbidden = errors.New("permission to message this conversation is required")

// HoldObject names one object an irreversible action affects.
type HoldObject struct {
	Kind string `json:"kind"`
	ID   string `json:"id"`
	Name string `json:"name,omitempty"`
}

// AssistantHold is an irreversible assistant tool call stored until the user
// confirms or cancels it. Payload holds the validated arguments that confirm
// executes exactly.
type AssistantHold struct {
	ID          string          `json:"id" db:"id"`
	WorkspaceID string          `json:"workspace_id" db:"workspace_id"`
	SessionID   string          `json:"session_id" db:"session_id"`
	TaskID      string          `json:"task_id" db:"task_id"`
	Surface     string          `json:"-" db:"surface"`
	Action      string          `json:"action" db:"action"`
	Payload     json.RawMessage `json:"-" db:"-"`
	Summary     string          `json:"summary" db:"summary"`
	Affected    []HoldObject    `json:"affected" db:"-"`
	Status      HoldStatus      `json:"status" db:"status"`
	Error       string          `json:"error,omitempty" db:"error"`
	ResolvedBy  string          `json:"resolved_by,omitempty" db:"resolved_by"`
	CreatedAt   time.Time       `json:"created_at" db:"created_at"`
	ResolvedAt  *time.Time      `json:"resolved_at,omitempty" db:"resolved_at"`
}

// Open reports whether the hold still waits for the user.
func (h *AssistantHold) Open() bool {
	return h.Status == HoldStatusHeld
}
