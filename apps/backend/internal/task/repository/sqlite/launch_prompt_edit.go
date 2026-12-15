package sqlite

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"

	"github.com/jmoiron/sqlx"
	"github.com/kandev/kandev/internal/task/models"
	"github.com/kandev/kandev/internal/task/repository/repoerrors"
)

// Patch the protected launch key under the field update's task lock. A consumed
// launch must never be recreated from an earlier task snapshot.
func (r *Repository) editLaunchPrompt(ctx context.Context, tx *sqlx.Tx, result *models.TaskFieldUpdateResult, update models.TaskFieldUpdate) error {
	edit := update.LaunchPrompt
	if edit == nil {
		return nil
	}
	if update.Metadata != nil {
		return repoerrors.ErrTaskVersionConflict
	}
	task := result.Task
	metadata, err := r.lockMetadataRow(ctx, tx, "tasks", "task", task.ID)
	if err != nil {
		return err
	}
	launch, prior, err := decodeDeferredLaunch(metadata)
	if err != nil {
		return err
	}
	if launch == nil {
		return repoerrors.ErrNoPendingDeferredLaunch
	}
	var started bool
	if err := tx.GetContext(ctx, &started, tx.Rebind(`SELECT EXISTS (SELECT 1 FROM task_sessions WHERE task_id = ?)`), task.ID); err != nil {
		return err
	}
	if started {
		return repoerrors.ErrDeferredLaunchAlreadyStarted
	}
	if err := patchLaunchPrompt(launch, prior, edit, result); err != nil {
		return err
	}
	payload, err := models.CanonicalJSONOf(launch)
	if err != nil {
		return err
	}
	// Preserve the database's number literals through the full-row update.
	task.Metadata[models.MetaKeyDeferredLaunch] = launch
	if string(payload) != prior.canonical {
		result.LaunchVersion = launchDigest(payload)
	}
	return nil
}

func launchDigest(payload []byte) string {
	digest := sha256.Sum256(payload)
	return hex.EncodeToString(digest[:])
}

func patchLaunchPrompt(launch map[string]any, prior DeferredLaunchPrior, edit *models.LaunchPromptEdit, result *models.TaskFieldUpdateResult) error {
	nested, _ := launch[models.CeilingLaunchPayloadKey].(map[string]any)
	if edit.Restore != nil {
		if launchDigest([]byte(prior.canonical)) != edit.ExpectedVersion {
			return repoerrors.ErrTaskVersionConflict
		}
		restorePromptValue(launch, edit.Restore.Root)
		if nested != nil {
			restorePromptValue(nested, edit.Restore.Payload)
		}
		return nil
	}
	if edit.Prompt == "" {
		return repoerrors.ErrTaskVersionConflict
	}
	result.PriorPrompt = &models.LaunchPromptSnapshot{Root: promptValue(launch), Payload: promptValue(nested)}
	launch["prompt"] = edit.Prompt
	if nested != nil {
		nested["prompt"] = edit.Prompt
	}
	return nil
}

func promptValue(record map[string]any) json.RawMessage {
	value, ok := record["prompt"]
	if !ok {
		return nil
	}
	raw, _ := json.Marshal(value)
	return raw
}

func restorePromptValue(record map[string]any, value json.RawMessage) {
	if value == nil {
		delete(record, "prompt")
		return
	}
	record["prompt"] = value
}
