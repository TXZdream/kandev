package models

// ReviewPublication retains only displaced findings and the committed version.
type ReviewPublication struct {
	TaskTitle   string               `json:"-"`
	WorkspaceID string               `json:"workspace_id"`
	WorkflowID  string               `json:"workflow_id"`
	TaskID      string               `json:"task_id"`
	RunID       string               `json:"run_id"`
	Version     string               `json:"version"`
	Replaced    []*TaskReviewFinding `json:"replaced"`
}
