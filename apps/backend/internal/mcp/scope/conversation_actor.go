package scope

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"github.com/kandev/kandev/internal/auth/authn"
	"github.com/kandev/kandev/internal/task/models"
)

// A shared conversation follows the person who sent this turn. Executor
// ownership remains bound to the session and is checked separately.
func (r *Resolver) conversationActor(ctx context.Context, session *models.TaskSession) (context.Context, error) {
	if r.enforced == nil || !r.enforced() {
		return ctx, nil
	}
	if session == nil || r.identities == nil {
		return nil, errors.New("conversation identity unavailable")
	}
	userID, err := r.turnActorID(ctx, session)
	if err != nil {
		return nil, err
	}
	identity, ok := r.identities.IdentityForUser(ctx, userID)
	if !ok || identity.UserID != userID || identity.Synthetic {
		return nil, errors.New("conversation actor is not active")
	}
	return authn.WithIdentity(ctx, identity), nil
}

func (r *Resolver) turnActorID(ctx context.Context, session *models.TaskSession) (string, error) {
	lookup, ok := r.tasks.(interface {
		GetActiveTurnBySessionID(context.Context, string) (*models.Turn, error)
	})
	if !ok {
		return "", errors.New("conversation turn lookup unavailable")
	}
	turn, err := lookup.GetActiveTurnBySessionID(ctx, session.ID)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return "", fmt.Errorf("resolve conversation turn: %w", err)
	}
	userID := session.ExecutorActorUserID
	if turn != nil {
		if turn.TaskID != session.TaskID || turn.TaskSessionID != session.ID {
			return "", errors.New("conversation turn does not match session")
		}
		if actor, present := turn.Metadata[models.TurnMetaKeyTurnChangeActorUserID]; present {
			userID, _ = actor.(string)
		}
	}
	if userID == "" {
		return "", errors.New("conversation actor unavailable")
	}
	return userID, nil
}
