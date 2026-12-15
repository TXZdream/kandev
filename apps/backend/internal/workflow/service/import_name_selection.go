package service

import (
	"context"

	"github.com/kandev/kandev/internal/workflow/models"
)

type workflowImportSelection struct {
	indexes []int
	skipped []string
}

func selectWorkflowImports(export *models.WorkflowExport, existingNames map[string]bool) workflowImportSelection {
	seen := make(map[string]bool, len(existingNames)+len(export.Workflows))
	for name, exists := range existingNames {
		seen[name] = exists
	}
	selection := workflowImportSelection{skipped: make([]string, 0)}
	for index, workflow := range export.Workflows {
		if seen[workflow.Name] {
			selection.skipped = append(selection.skipped, workflow.Name)
			continue
		}
		seen[workflow.Name] = true
		selection.indexes = append(selection.indexes, index)
	}
	return selection
}

func (selection workflowImportSelection) names(export *models.WorkflowExport) []string {
	names := make([]string, 0, len(selection.indexes))
	for _, index := range selection.indexes {
		names = append(names, export.Workflows[index].Name)
	}
	return names
}

// PreviewWorkflowNames uses the same duplicate filtering as the import.
func (s *Service) PreviewWorkflowNames(ctx context.Context, workspaceID string, export *models.WorkflowExport) ([]string, []string, error) {
	selection, err := s.workflowSelection(ctx, workspaceID, export)
	if err != nil {
		return nil, nil, err
	}
	return selection.names(export), selection.skipped, nil
}

func (s *Service) workflowSelection(ctx context.Context, workspaceID string, export *models.WorkflowExport) (workflowImportSelection, error) {
	var empty workflowImportSelection
	if err := s.AuthorizeWorkspace(ctx, workspaceID); err != nil {
		return empty, err
	}
	if err := s.EnsureWorkspaceMutable(ctx, workspaceID); err != nil {
		return empty, err
	}
	if err := validateImportExport(export); err != nil {
		return empty, err
	}
	existing, err := s.importExistingWorkflowNames(ctx, workspaceID)
	if err != nil {
		return empty, err
	}
	return selectWorkflowImports(export, existing), nil
}
