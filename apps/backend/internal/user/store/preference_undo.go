package store

import (
	"bytes"
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"time"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"

	"github.com/kandev/kandev/internal/user/models"
)

var ErrPreferenceEditNotFound = errors.New("personal preference edit not found")

type PreferenceEdits interface {
	SavePreferenceEdit(context.Context, string, *models.UserSettings, *models.UserSettings, *models.TaskCreateLastUsed) (*models.UserSettings, string, error)
	UndoPreferenceEdit(context.Context, string, string, string) (*models.UserSettings, error)
}

type preferenceFields map[string]json.RawMessage

const layoutField = "sidebar_layouts_by_workspace"

func preferenceValues(workspace string, settings *models.UserSettings) (preferenceFields, error) {
	data, err := marshalUserSettingsPayload(settings)
	if err != nil {
		return nil, err
	}
	var fields preferenceFields
	if err = json.Unmarshal(data, &fields); err != nil {
		return nil, err
	}
	layout, ok := settings.SidebarLayoutsByWorkspace[workspace]
	if !ok {
		layout = models.DefaultSidebarLayout()
	}
	layout.Revision = 0
	fields[layoutField], err = json.Marshal(layout)
	return fields, err
}

func preferenceDigest(values preferenceFields) (string, error) {
	raw, err := json.Marshal(values)
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("%x", sha256.Sum256(raw)), nil
}

// Keep only changed values under the account. The workspace receipt refers to an opaque ID.
func savePreferenceDelta(ctx context.Context, tx *sqlx.Tx, workspace string, prior, saved *models.UserSettings) (string, error) {
	before, err := preferenceValues(workspace, prior)
	if err != nil {
		return "", err
	}
	after, err := preferenceValues(workspace, saved)
	if err != nil {
		return "", err
	}
	for key, value := range before {
		if bytes.Equal(value, after[key]) {
			delete(before, key)
			delete(after, key)
		}
	}
	if len(before) == 0 {
		return "", nil
	}
	digest, err := preferenceDigest(after)
	if err != nil {
		return "", err
	}
	raw, err := json.Marshal(before)
	if err != nil {
		return "", err
	}
	token := uuid.NewString()
	_, err = tx.ExecContext(ctx, tx.Rebind(`INSERT INTO user_preference_undo (id,user_id,workspace_id,before_json,after_hash)
 VALUES (?,?,?,?,?)`), token, prior.UserID, workspace, string(raw), digest)
	return token, err
}

func (r *sqliteRepository) SavePreferenceEdit(ctx context.Context, workspace string, prior, next *models.UserSettings, patch *models.TaskCreateLastUsed) (*models.UserSettings, string, error) {
	if workspace == "" || prior.UserID == "" || prior.UserID != next.UserID {
		return nil, "", ErrPreferenceEditNotFound
	}
	query, args, err := r.settingsStatement(next, patch, prior.Revision)
	if err != nil {
		return nil, "", err
	}
	tx, err := r.db.BeginTxx(ctx, nil)
	if err != nil {
		return nil, "", err
	}
	defer func() { _ = tx.Rollback() }()
	saved, err := scanUserSettings(tx.QueryRowContext(ctx, tx.Rebind(query), args...), prior.UserID)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, "", ErrUserSettingsRevisionConflict
	}
	if err != nil {
		return nil, "", err
	}
	token, err := savePreferenceDelta(ctx, tx, workspace, prior, saved)
	if err != nil {
		return nil, "", err
	}
	return saved, token, tx.Commit()
}

// Consume the inverse in the same transaction as the revision-checked restoration.
func (r *sqliteRepository) UndoPreferenceEdit(ctx context.Context, userID, workspace, token string) (*models.UserSettings, error) {
	tx, err := r.db.BeginTxx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()
	var raw, digest string
	err = tx.QueryRowContext(ctx, tx.Rebind(`DELETE FROM user_preference_undo WHERE id=? AND user_id=? AND workspace_id=? RETURNING before_json,after_hash`), token, userID, workspace).Scan(&raw, &digest)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrPreferenceEditNotFound
	}
	if err != nil {
		return nil, err
	}
	current, err := scanUserSettings(tx.QueryRowContext(ctx, tx.Rebind(`SELECT settings,updated_at,settings_revision FROM users WHERE id=?`), userID), userID)
	if err != nil {
		return nil, err
	}
	data, err := restorePreferenceValues(ctx, tx, current, workspace, raw, digest)
	if err != nil {
		return nil, err
	}
	restored, err := scanUserSettings(tx.QueryRowContext(ctx, tx.Rebind(`UPDATE users SET settings=?, updated_at=?, settings_revision=settings_revision+1
 WHERE id=? AND settings_revision=? RETURNING settings,updated_at,settings_revision`), string(data), time.Now().UTC(), userID, current.Revision), userID)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrUserSettingsRevisionConflict
	}
	if err != nil {
		return nil, err
	}
	return restored, tx.Commit()
}

func restorePreferenceValues(ctx context.Context, tx *sqlx.Tx, current *models.UserSettings, workspace, raw, digest string) ([]byte, error) {
	fields, err := preferenceValues(workspace, current)
	if err != nil {
		return nil, err
	}
	var before preferenceFields
	if err := json.Unmarshal([]byte(raw), &before); err != nil {
		return nil, err
	}
	observed := preferenceFields{}
	for key := range before {
		observed[key] = fields[key]
	}
	actual, err := preferenceDigest(observed)
	if err != nil {
		return nil, err
	}
	if actual != digest {
		return nil, ErrUserSettingsRevisionConflict
	}
	if original, ok := before[layoutField]; ok {
		before[layoutField], err = restoreLayout(current, workspace, original)
		if err != nil {
			return nil, err
		}
	}
	return overlayPreferenceFields(ctx, tx, current, before)
}

func restoreLayout(current *models.UserSettings, workspace string, original json.RawMessage) (json.RawMessage, error) {
	var layout models.SidebarLayout
	if err := json.Unmarshal(original, &layout); err != nil {
		return nil, err
	}
	layouts := maps.Clone(current.SidebarLayoutsByWorkspace)
	if layouts == nil {
		layouts = map[string]models.SidebarLayout{}
	}
	layout.Revision = layouts[workspace].Revision + 1
	layouts[workspace] = layout
	return json.Marshal(layouts)
}

// Overlay the inverse onto the original blob to retain unrecognized keys.
func overlayPreferenceFields(ctx context.Context, tx *sqlx.Tx, current *models.UserSettings, before preferenceFields) ([]byte, error) {
	var stored string
	err := tx.QueryRowContext(ctx, tx.Rebind(`SELECT settings FROM users WHERE id=? AND settings_revision=?`), current.UserID, current.Revision).Scan(&stored)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrUserSettingsRevisionConflict
	}
	if err != nil {
		return nil, err
	}
	var result preferenceFields
	if err = json.Unmarshal([]byte(stored), &result); err != nil {
		return nil, err
	}
	if result == nil {
		return nil, ErrUserSettingsRevisionConflict
	}
	for key, value := range before {
		result[key] = value
	}
	return json.Marshal(result)
}
