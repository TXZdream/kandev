package store

import (
	"context"
	"time"

	"github.com/jmoiron/sqlx"
	"github.com/kandev/kandev/internal/db/dialect"
)

type agentVersionKey struct{}
type agentVersion struct {
	id string
	at time.Time
}

// WithAgentVersion binds an agent edit or profile creation to its observed parent.
func WithAgentVersion(ctx context.Context, id string, at time.Time) context.Context {
	return context.WithValue(ctx, agentVersionKey{}, agentVersion{id, at})
}

func checkProfileParent(ctx context.Context, tx *sqlx.Tx, id string) error {
	version, guarded := ctx.Value(agentVersionKey{}).(agentVersion)
	if !guarded {
		return nil
	}
	query := "SELECT updated_at FROM agents WHERE id = ?"
	if dialect.IsPostgres(tx.DriverName()) {
		query += " FOR UPDATE"
	}
	var at time.Time
	if err := tx.GetContext(ctx, &at, tx.Rebind(query), id); err != nil {
		return err
	}
	if id != version.id || !at.Equal(version.at) {
		return ErrProfileChanged
	}
	return nil
}
