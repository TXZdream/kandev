package scope

import (
	"context"
	"database/sql"
	"errors"
	"testing"

	"github.com/kandev/kandev/internal/auth/authn"
	"github.com/kandev/kandev/internal/task/models"
	"github.com/stretchr/testify/require"
)

type conversationLookup struct {
	principalLookup
	turn *models.Turn
	err  error
}

func (l conversationLookup) GetActiveTurnBySessionID(context.Context, string) (*models.Turn, error) {
	return l.turn, l.err
}

func TestConversationActor(t *testing.T) {
	owner := authn.Identity{UserID: "owner", Role: authn.RoleAdmin}
	users := fakeIdentityLookup{"owner": owner, "starter": {UserID: "starter", Role: authn.RoleMember}, "sender": {UserID: "sender", Role: authn.RoleMember}}
	ctx := authn.WithIdentity(t.Context(), owner)
	for _, config := range []bool{false, true} {
		session := &models.TaskSession{ID: "session", TaskID: "task", ExecutorActorUserID: "starter", Metadata: map[string]any{"config_mode": config}}
		lookup := &conversationLookup{principalLookup: principalLookup{
			task: &models.Task{ID: "task", WorkspaceID: "ws"}, session: session,
			workspace: &models.Workspace{ID: "ws", OwnerID: owner.UserID},
		}, err: sql.ErrNoRows}
		r := newResolver(t, lookup, users, true)
		resolve := func() (context.Context, error) { return r.ScopePrincipal(ctx, "task", "session") }
		scoped, err := resolve()
		require.NoError(t, err)
		require.Equal(t, users["starter"], identityOf(t, scoped))
		lookup.err = nil
		lookup.turn = &models.Turn{TaskSessionID: session.ID, TaskID: session.TaskID, Metadata: map[string]any{models.TurnMetaKeyTurnChangeActorUserID: "sender"}}
		scoped, err = resolve()
		require.NoError(t, err)
		require.Equal(t, users["sender"], identityOf(t, scoped))
		actor, bound := models.ExecutorActorFromContext(scoped)
		require.True(t, bound)
		require.Equal(t, "starter", actor)
		lookup.turn.Metadata[models.TurnMetaKeyTurnChangeActorUserID] = "disabled"
		_, err = resolve()
		require.Error(t, err)
		lookup.turn.TaskSessionID = "other"
		lookup.turn.Metadata[models.TurnMetaKeyTurnChangeActorUserID] = "owner"
		_, err = resolve()
		require.Error(t, err)
		lookup.err = errors.New("lookup failed")
		_, err = resolve()
		require.Error(t, err)
		lookup.turn, lookup.err = nil, sql.ErrNoRows
		session.ExecutorActorUserID = ""
		_, err = resolve()
		require.Error(t, err)
	}
}
