// Package review binds an attended settings write to the state the user approved.
package review

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
	"time"
)

const (
	Utility      = "utility_agent"
	Editor       = "editor"
	Notification = "notification_provider"
	Runtime      = "runtime_flag"
	Storage      = "storage_maintenance"
)

func Managed(kind string) bool {
	switch kind {
	case Utility, Editor, Notification, Runtime, Storage:
		return true
	}
	return false
}

var ErrChanged = errors.New("settings changed after review")

type State struct {
	Kind, ID, Name, Description, Owner string
	Version                            time.Time
	Digest                             [32]byte
	Override                           *bool
	Restart                            bool
}

func Fingerprint(value any) ([32]byte, error) {
	raw, err := json.Marshal(value)
	return sha256.Sum256(raw), err
}

type stateKey struct{}

func WithState(ctx context.Context, state State) context.Context {
	return context.WithValue(ctx, stateKey{}, state)
}

func FromContext(ctx context.Context) (State, bool) {
	state, ok := ctx.Value(stateKey{}).(State)
	return state, ok
}

type writer interface {
	ExecContext(context.Context, string, ...any) (sql.Result, error)
}

// UpdateRow adds the approved version before binding placeholders. Provider
// updates keep their owner predicate and subscription transaction.
func UpdateRow(ctx context.Context, w writer, rebind func(string) string, kind, id, query string, args ...any) (sql.Result, error) {
	state, checked := FromContext(ctx)
	if checked {
		if state.Kind != kind || state.ID != id || state.Version.IsZero() {
			return nil, ErrChanged
		}
		query += " AND updated_at = ?"
		args = append(args, state.Version)
	}
	result, err := w.ExecContext(ctx, rebind(query), args...)
	if err != nil || !checked {
		return result, err
	}
	n, err := result.RowsAffected()
	if err != nil {
		return nil, err
	}
	if n != 1 {
		return nil, ErrChanged
	}
	return result, nil
}
