package backendapp

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/jmoiron/sqlx"

	"github.com/kandev/kandev/internal/authz"
	"github.com/kandev/kandev/internal/canvas"
	mcphandlers "github.com/kandev/kandev/internal/mcp/handlers"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/plugins/instances"
	"github.com/kandev/kandev/internal/plugins/state"
	"github.com/kandev/kandev/internal/task/models"
	wf "github.com/kandev/kandev/internal/workflow/models"
	workflowservice "github.com/kandev/kandev/internal/workflow/service"
)

type canvasStateSnapshot struct {
	CanvasID  string
	Authority instances.PublishAuthority
	Key       string
	Previous  []byte
	Revision  int64
}

func (s *canvasAuthoringService) registerStateJournal(journal *workflowservice.Service) {
	if journal != nil {
		s.journal = journal
		journal.RegisterChangeInverse(wf.ChangeKindCanvasState, s.undoCanvasState)
	}
}

func (s *canvasAuthoringService) authorizeStateWrite(ctx context.Context, task *models.Task, item *canvas.Canvas) error {
	if err := s.tasks.AuthorizeTaskScope(ctx, task.ID, authz.ScopeTaskWrite); err != nil {
		return err
	}
	if item.ScopeKind == canvas.ScopeWorkspace || item.DataScopeKind == canvas.ScopeWorkspace {
		return s.tasks.AuthorizeWorkspaceScope(ctx, task.WorkspaceID, authz.ScopeWorkspaceManage)
	}
	return nil
}

func (s *canvasAuthoringService) setState(ctx context.Context, store *state.InstanceStore, task *models.Task, item *canvas.Canvas, request mcphandlers.CanvasSetStateRequest) (state.InstanceStateEntry, error) {
	caller, ok := mcpscope.PrincipalFromContext(ctx)
	if !ok || caller.WorkspaceID != task.WorkspaceID || caller.CallerTaskID != task.ID || caller.CallerSessionID != request.Agent.SessionID || s.journal == nil {
		return state.InstanceStateEntry{}, errors.New("canvas state caller or journal unavailable")
	}
	if err := s.authorizeStateWrite(ctx, task, item); err != nil {
		return state.InstanceStateEntry{}, err
	}
	return writeCanvasState(ctx, s.journal, store, task, item, request)
}

func (snapshot canvasStateSnapshot) resourceID() string {
	return fmt.Sprintf("canvas:%x", sha256.Sum256([]byte(snapshot.Authority.InstanceID+"\x00"+snapshot.Key)))
}

func writeCanvasState(ctx context.Context, journal *workflowservice.Service, store *state.InstanceStore, task *models.Task, item *canvas.Canvas, req mcphandlers.CanvasSetStateRequest) (state.InstanceStateEntry, error) {
	snapshot := canvasStateSnapshot{CanvasID: item.ID, Key: req.Key, Authority: canvasPublishAuthority(item)}
	var entry state.InstanceStateEntry
	var publish func()
	err := store.WithTx(ctx, func(tx *sqlx.Tx) error {
		if err := instances.LockCanvasAuthorityTx(ctx, tx, snapshot.Authority); err != nil {
			return err
		}
		prior, found, err := store.GetTx(ctx, tx, item.PluginInstanceID, req.Key)
		if err != nil {
			return err
		}
		if found && !prior.Deleted {
			snapshot.Previous = prior.Value
		}
		if req.ExpectedRevision != nil && *req.ExpectedRevision != prior.Revision {
			return &state.ConflictError{CurrentRevision: prior.Revision}
		}
		entry, err = store.SetTx(ctx, tx, item.PluginInstanceID, req.Key, req.Value, &prior.Revision, "agent")
		if err != nil {
			return err
		}
		snapshot.Revision = entry.Revision
		publish, err = journal.InsertResourceChangeTx(ctx, tx, wf.ResourceChange{WorkspaceID: task.WorkspaceID, ContainerID: task.WorkflowID,
			Kind: wf.ChangeKindCanvasState, ResourceID: snapshot.resourceID(), Before: snapshot, After: map[string]string{"title": item.Title}})
		return err
	})
	if err != nil {
		return state.InstanceStateEntry{}, err
	}
	publish()
	return entry, nil
}

func (s *canvasAuthoringService) undoCanvasState(ctx context.Context, change *wf.WorkspaceChange) error {
	var snapshot canvasStateSnapshot
	if json.Unmarshal(change.Before, &snapshot) != nil || snapshot.CanvasID == "" {
		return wf.ErrChangeResourceChanged
	}
	task, err := s.tasks.GetTask(ctx, change.TaskID)
	if err != nil || task == nil || task.WorkspaceID != change.WorkspaceID || task.WorkflowID != change.ContainerID {
		return wf.ErrChangeResourceChanged
	}
	agent := mcphandlers.CanvasAgentContext{TaskID: task.ID, SessionID: change.SessionID}
	item, err := s.authorizedCanvas(ctx, task, agent, snapshot.CanvasID)
	if err != nil {
		return wf.ErrChangeResourceChanged
	}
	if err := s.authorizeStateWrite(ctx, task, item); err != nil {
		return err
	}
	return restoreCanvasState(ctx, s.plugins.InstanceState(), item, change)
}

func restoreCanvasState(ctx context.Context, store *state.InstanceStore, item *canvas.Canvas, change *wf.WorkspaceChange) error {
	var snapshot canvasStateSnapshot
	if store == nil || json.Unmarshal(change.Before, &snapshot) != nil || snapshot.Revision <= 0 ||
		snapshot.CanvasID != item.ID || snapshot.Authority != canvasPublishAuthority(item) || change.ResourceID != snapshot.resourceID() {
		return wf.ErrChangeResourceChanged
	}
	err := store.WithTx(ctx, func(tx *sqlx.Tx) error {
		if err := instances.LockCanvasAuthorityTx(ctx, tx, snapshot.Authority); err != nil {
			return err
		}
		if snapshot.Previous == nil {
			_, err := store.DeleteTx(ctx, tx, item.PluginInstanceID, snapshot.Key, &snapshot.Revision, "undo")
			return err
		}
		_, err := store.SetTx(ctx, tx, item.PluginInstanceID, snapshot.Key, snapshot.Previous, &snapshot.Revision, "undo")
		return err
	})
	if errors.Is(err, state.ErrConflict) || errors.Is(err, instances.ErrStaleCanvasPublish) || errors.Is(err, instances.ErrNotFound) {
		return wf.ErrChangeResourceChanged
	}
	return err
}
