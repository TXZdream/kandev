package orchestrator

import (
	"context"
	"errors"

	"github.com/kandev/kandev/internal/task/models"
)

// StopSessionIdentity distinguishes replacement executions and turns in a reused session.
type StopSessionIdentity struct {
	Name, IncarnationID, ExecutionID, TurnID string
	State                                    models.TaskSessionState
}

func StopIdentity(session *models.TaskSession, turnID string) StopSessionIdentity {
	return StopSessionIdentity{Name: session.Name, IncarnationID: session.QueueIncarnationID, ExecutionID: session.AgentExecutionID, TurnID: turnID, State: session.State}
}

type ReviewedTaskStop struct {
	TaskID, WorkspaceID, ParentID, Title string
	Sessions                             map[string]StopSessionIdentity
}

type reviewedTaskStopKey struct{}

func WithReviewedTaskStop(ctx context.Context, stop ReviewedTaskStop) context.Context {
	return context.WithValue(ctx, reviewedTaskStopKey{}, stop)
}

var errTaskStopChanged = errors.New("active task sessions changed since review")

func (s *Service) checkStopSelection(ctx context.Context, taskID string, sessions []*models.TaskSession) error {
	stop, ok := ctx.Value(reviewedTaskStopKey{}).(ReviewedTaskStop)
	if !ok {
		return nil
	}
	task, err := s.repo.GetTask(ctx, taskID)
	if err != nil || task == nil || task.ID != stop.TaskID || task.WorkspaceID != stop.WorkspaceID || task.ParentID != stop.ParentID || task.Title != stop.Title || len(sessions) != len(stop.Sessions) {
		return errTaskStopChanged
	}
	for _, session := range sessions {
		if err := s.checkStopSession(ctx, session); err != nil {
			return err
		}
	}
	return nil
}

// Recheck after acquiring the per-session cancellation guard. The selection
// may have been current before waiting for the preceding turn to settle.
func (s *Service) checkStopSession(ctx context.Context, session *models.TaskSession) error {
	stop, ok := ctx.Value(reviewedTaskStopKey{}).(ReviewedTaskStop)
	if !ok {
		return nil
	}
	if session == nil || session.TaskID != stop.TaskID {
		return errTaskStopChanged
	}
	expected, ok := stop.Sessions[session.ID]
	if !ok || expected.IncarnationID == "" {
		return errTaskStopChanged
	}
	turnID, err := s.peekActiveTurnID(ctx, session.ID)
	if err != nil || expected != StopIdentity(session, turnID) {
		return errTaskStopChanged
	}
	return nil
}

func coordinatorStopSessionID(session *models.TaskSession) string {
	if session == nil {
		return ""
	}
	return session.ID
}

// A peer interrupt addresses just one reviewed session, even on a multi-session task.
func (s *Service) checkReviewedInterrupt(ctx context.Context, taskID, sessionID string) error {
	if _, ok := ctx.Value(reviewedTaskStopKey{}).(ReviewedTaskStop); !ok {
		return nil
	}
	session, err := s.repo.GetTaskSession(ctx, sessionID)
	if err != nil || session == nil || session.ID != sessionID {
		return errTaskStopChanged
	}
	return s.checkStopSelection(ctx, taskID, []*models.TaskSession{session})
}
