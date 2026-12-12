package models

import (
	"encoding/json"
	"testing"
)

func stepSnapshot(t *testing.T, name string, rules []interface{}) json.RawMessage {
	t.Helper()
	step := WorkflowStep{ID: "step-1", Name: name}
	if rules != nil {
		step.Events.OnEnter = []OnEnterAction{{
			Type:   OnEnterConfigureSession,
			Config: map[string]interface{}{"rules": rules},
		}}
	}
	raw, err := json.Marshal(step)
	if err != nil {
		t.Fatal(err)
	}
	return raw
}

func TestStepSessionSettingsChanged(t *testing.T) {
	luna := []interface{}{map[string]interface{}{"agent_name": "codex", "operation": "set", "model": "luna"}}
	sol := []interface{}{map[string]interface{}{"agent_name": "codex", "operation": "set", "model": "sol"}}

	cases := []struct {
		name          string
		before, after json.RawMessage
		want          bool
	}{
		{"added", stepSnapshot(t, "Build", nil), stepSnapshot(t, "Build", luna), true},
		{"model changed", stepSnapshot(t, "Build", luna), stepSnapshot(t, "Build", sol), true},
		{"removed", stepSnapshot(t, "Build", luna), stepSnapshot(t, "Build", nil), true},
		{"rename only", stepSnapshot(t, "Build", luna), stepSnapshot(t, "Ship", luna), false},
		{"unreadable", json.RawMessage(`not json`), stepSnapshot(t, "Build", luna), false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := StepSessionSettingsChanged(tc.before, tc.after); got != tc.want {
				t.Fatalf("StepSessionSettingsChanged = %v, want %v", got, tc.want)
			}
		})
	}
}
