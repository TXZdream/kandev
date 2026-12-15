package models

import (
	"errors"
	"reflect"

	"github.com/kandev/kandev/internal/common/securityutil"
)

// TaskRepositoryBase contains only the attachment fields that select a comparison base.
type TaskRepositoryBase struct {
	TaskID       string               `json:"task_id"`
	RepositoryID string               `json:"repository_id"`
	Checkout     string               `json:"checkout_branch"`
	Branch       string               `json:"base_branch"`
	Manual       bool                 `json:"manual"`
	Selection    *BaseBranchSelection `json:"selection,omitempty"`
	Target       *ComparisonTarget    `json:"target,omitempty"`
}

func (r *TaskRepository) ComparisonBase() (TaskRepositoryBase, error) {
	base := TaskRepositoryBase{TaskID: r.TaskID, RepositoryID: r.RepositoryID, Checkout: r.CheckoutBranch, Branch: r.BaseBranch, Manual: HasManualBaseBranchOverride(r.Metadata)}
	selection, present, err := LoadBaseBranchSelection(r.Metadata)
	if err != nil {
		return base, err
	}
	if present {
		base.Selection = &selection
	}
	target, present, err := LoadComparisonTarget(r.Metadata)
	if err != nil {
		return base, err
	}
	if present {
		base.Target = &target
	}
	return base, nil
}

func (b TaskRepositoryBase) Equal(other TaskRepositoryBase) bool { return reflect.DeepEqual(b, other) }

func (b TaskRepositoryBase) WithManualBranch(branch string) TaskRepositoryBase {
	b.Branch = branch
	b.Target = nil
	b.Manual = true
	b.Selection = &BaseBranchSelection{Version: BaseBranchSelectionVersion, Branch: branch, Source: BaseBranchSelectionSourceExplicit}
	return b
}

// ApplyTo preserves unrelated metadata on the locked attachment.
func (b TaskRepositoryBase) ApplyTo(r *TaskRepository) error {
	if r.TaskID != b.TaskID || r.RepositoryID != b.RepositoryID || r.CheckoutBranch != b.Checkout {
		return errors.New("comparison base belongs to a different attachment")
	}
	if b.Branch != "" && !securityutil.IsValidBaseBranchRef(b.Branch) {
		return errors.New("invalid comparison base")
	}
	if r.Metadata == nil {
		r.Metadata = make(map[string]any)
	}
	delete(r.Metadata, ComparisonTargetMetadataKey)
	delete(r.Metadata, BaseBranchSelectionMetadataKey)
	delete(r.Metadata, ManualBaseBranchOverrideMetadataKey)
	if b.Target != nil {
		if err := PutComparisonTarget(r.Metadata, b.Target); err != nil {
			return err
		}
	}
	if b.Selection != nil {
		if err := PutBaseBranchSelection(r.Metadata, b.Selection); err != nil {
			return err
		}
	}
	if b.Manual {
		r.Metadata[ManualBaseBranchOverrideMetadataKey] = true
	}
	r.BaseBranch = b.Branch
	return nil
}
