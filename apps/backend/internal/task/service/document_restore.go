package service

import (
	"context"

	"github.com/kandev/kandev/internal/task/contract"
	"github.com/kandev/kandev/internal/task/models"
)

// RestoreDocumentForCaller rechecks the handoff relationship before undoing
// creation or appending the prior content as a separate revision.
func (s *HandoffService) RestoreDocumentForCaller(ctx context.Context, caller, taskID, key string, previous *models.TaskDocument) error {
	ok, err := canWriteDocuments(ctx, repoTaskLookupAdapter{r: s.tasks}, caller, taskID)
	if err != nil {
		return err
	}
	if !ok {
		return ErrAccessDenied
	}
	if previous.ID == "" {
		if _, reviewed := contract.ReviewedTaskDeletionFromContext(ctx); !reviewed {
			return ErrAccessDenied
		}
		return s.docs.DeleteDocument(ctx, taskID, key)
	}
	if contract.ContentWriteFromContext(ctx) == nil {
		return ErrAccessDenied
	}
	rev := &models.TaskDocumentRevision{TaskID: taskID, DocumentKey: key, Title: previous.Title, Content: previous.Content, AuthorKind: previous.AuthorKind, AuthorName: previous.AuthorName}
	return s.docsRepo.WriteDocumentRevision(ctx, previous, rev, nil)
}
