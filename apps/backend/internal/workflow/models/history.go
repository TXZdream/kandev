package models

import "time"

// HistoryEntry pairs an immutable ordering key with the action that took effect.
type HistoryEntry struct {
	Key    string           `json:"key"`
	At     time.Time        `json:"at"`
	Change *WorkspaceChange `json:"change,omitempty"`
	Hold   *AssistantHold   `json:"hold,omitempty"`
}

type HistoryPage struct {
	Entries []HistoryEntry `json:"entries"`
	Next    string         `json:"next,omitempty"`
}
