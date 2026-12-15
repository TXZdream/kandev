package store

import (
	"context"
	"github.com/jmoiron/sqlx"
	"github.com/kandev/kandev/internal/db/dialect"
	"time"
)

type mcpVersionKey struct{}

// WithMCPConfigVersion binds a write to the document the caller inspected.
// A zero timestamp requires the document to still be absent.
func WithMCPConfigVersion(ctx context.Context, version time.Time) context.Context {
	return context.WithValue(ctx, mcpVersionKey{}, version)
}

func writeObservedMCPConfig(ctx context.Context, tx *sqlx.Tx, id string, enabled int, servers string,
	setEnabled, setServers bool, version, now time.Time) error {
	if version.IsZero() {
		result, err := tx.ExecContext(ctx, tx.Rebind(`
   INSERT INTO agent_profile_mcp_configs (profile_id,enabled,servers_json,meta_json,created_at,updated_at)
   VALUES (?, ?, ?, '{}', ?, ?) ON CONFLICT(profile_id) DO NOTHING`), id, enabled, servers, now, now)
		if err != nil {
			return err
		}
		return requireMCPWrite(result.RowsAffected())
	}
	result, err := tx.ExecContext(ctx, tx.Rebind(`
  UPDATE agent_profile_mcp_configs SET
   enabled = CASE WHEN ? = 1 THEN ? ELSE enabled END,
   servers_json = CASE WHEN ? = 1 THEN ? ELSE servers_json END,
   updated_at = ?
  WHERE profile_id = ? AND updated_at = ?`),
		dialect.BoolToInt(setEnabled), enabled, dialect.BoolToInt(setServers), servers, now, id, version)
	if err != nil {
		return err
	}
	return requireMCPWrite(result.RowsAffected())
}

func requireMCPWrite(rows int64, err error) error {
	if err != nil {
		return err
	}
	if rows != 1 {
		return ErrProfileChanged
	}
	return nil
}
