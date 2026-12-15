package service

import (
	"context"
	"errors"
)

type todayAttentionReader interface {
	ListTodayAttentionTaskIDs(context.Context, string) ([]string, error)
}

// ListTodayAttentionTaskIDs applies the same workspace access rules as the task list.
func (s *Service) ListTodayAttentionTaskIDs(ctx context.Context, workspaceID string) ([]string, error) {
	if err := s.authorizeWorkspaceID(ctx, workspaceID); err != nil {
		return nil, err
	}
	reader, ok := s.tasks.(todayAttentionReader)
	if !ok {
		return nil, errors.New("today attention lookup is unavailable")
	}
	return reader.ListTodayAttentionTaskIDs(ctx, workspaceID)
}
