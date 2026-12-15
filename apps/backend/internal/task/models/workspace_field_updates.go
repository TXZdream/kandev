package models

// WorkspaceFieldUpdate preserves omission separately from supplied values.
// For nullable defaults, a nil outer pointer omits the field and a nil inner
// pointer clears it. UnitID contains only an admitted placement change.
type WorkspaceFieldUpdate struct {
	ExpectedSettings            WorkspaceSettings
	Name                        *string
	Description                 *string
	DefaultExecutorID           **string
	DefaultEnvironmentID        **string
	DefaultAgentProfileID       **string
	DefaultConfigAgentProfileID **string
	ACPIdleSuspensionEnabled    *bool
	ACPIdleTimeoutMinutes       *int
	UnitID                      *string
}

// WorkspaceSettings contains only the fields selected for a receipt.
// A supplied empty ID represents the absence of a default.
type WorkspaceSettings struct {
	Name                        *string `json:"name,omitempty"`
	Description                 *string `json:"description,omitempty"`
	DefaultAgentProfileID       *string `json:"default_agent_profile_id,omitempty"`
	DefaultConfigAgentProfileID *string `json:"default_config_agent_profile_id,omitempty"`
	DefaultExecutorID           *string `json:"default_executor_id,omitempty"`
	DefaultEnvironmentID        *string `json:"default_environment_id,omitempty"`
}
