package models

import (
	"encoding/json"
	"reflect"
)

// StepSessionSettingsChanged reports whether a step update changed the
// session settings (the configure_session on-enter action) that sessions in
// the step run with. Unreadable snapshots count as unchanged.
func StepSessionSettingsChanged(before, after json.RawMessage) bool {
	beforeAction, beforeOK := stepSessionSettings(before)
	afterAction, afterOK := stepSessionSettings(after)
	if !beforeOK || !afterOK {
		return false
	}
	return !reflect.DeepEqual(beforeAction, afterAction)
}

// stepSessionSettings decodes a step snapshot's configure_session action into
// a generic value, so comparison ignores Go struct shape and key order.
func stepSessionSettings(snapshot json.RawMessage) (interface{}, bool) {
	var step WorkflowStep
	if len(snapshot) == 0 || json.Unmarshal(snapshot, &step) != nil {
		return nil, false
	}
	for _, action := range step.Events.OnEnter {
		if action.Type != OnEnterConfigureSession {
			continue
		}
		raw, err := json.Marshal(action.Config)
		if err != nil {
			return nil, false
		}
		var value interface{}
		if json.Unmarshal(raw, &value) != nil {
			return nil, false
		}
		return value, true
	}
	return nil, true
}
