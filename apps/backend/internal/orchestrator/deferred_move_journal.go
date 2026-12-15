package orchestrator

import (
	"context"

	"github.com/kandev/kandev/internal/task/models"
	wfmodels "github.com/kandev/kandev/internal/workflow/models"
)

// SetDeferredMoveJournal connects committed agent moves to conversation receipts.
func (s *Service) SetDeferredMoveJournal(record func(context.Context, *models.Task, *wfmodels.WorkflowStep, string, int64)) {
	s.deferredMoveJournal = record
}
