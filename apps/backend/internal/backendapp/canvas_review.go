package backendapp

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"

	"github.com/kandev/kandev/internal/canvas"
	mcphandlers "github.com/kandev/kandev/internal/mcp/handlers"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/plugins/instances"
	"github.com/kandev/kandev/internal/plugins/webapp"
	"github.com/kandev/kandev/internal/task/models"
	wf "github.com/kandev/kandev/internal/workflow/models"
)

type canvasBinding struct {
	Owner                 string
	Synthetic             bool
	Authority             instances.PublishAuthority
	Base, Pending, Digest string
}

func reviewCanvas(ctx context.Context, review mcphandlers.CanvasReview, task *models.Task, agent mcphandlers.CanvasAgentContext, objects []wf.HoldObject, binding canvasBinding) (*mcphandlers.CanvasApproval, error) {
	caller, ok := mcpscope.PrincipalFromContext(ctx)
	if !ok || caller.WorkspaceID != task.WorkspaceID || caller.CallerSessionID != agent.SessionID || caller.CallerTaskID != task.ID {
		return nil, canvasOperationError("execution_invalid", "the canvas conversation is unavailable", nil)
	}
	if !review.Preview && review.Approved == nil {
		return nil, nil
	}
	objects = append(objects, wf.HoldObject{Kind: "task", ID: task.ID, Name: task.Title})
	data, err := json.Marshal([]any{agent, task.WorkspaceID, objects, binding})
	if err != nil {
		return nil, err
	}
	fingerprint := fmt.Sprintf("%x", sha256.Sum256(data))
	if review.Preview {
		return &mcphandlers.CanvasApproval{WorkspaceID: task.WorkspaceID, Fingerprint: fingerprint, Affected: objects}, nil
	}
	if review.Approved.WorkspaceID != task.WorkspaceID || review.Approved.Fingerprint != fingerprint {
		return nil, canvasOperationError("canvas_changed", "canvas or source changed since confirmation was requested", nil)
	}
	return nil, nil
}

func reviewCanvasPackage(ctx context.Context, task *models.Task, item *canvas.Canvas, req mcphandlers.CanvasPublishRequest, pkg *webapp.Package, binding canvasBinding) (*mcphandlers.CanvasApproval, error) {
	binding.Digest = pkg.Digest
	if item.PendingRelease != nil {
		binding.Pending = item.PendingRelease.ID
	}
	objects := []wf.HoldObject{{Kind: "canvas", ID: item.ID, Name: item.Title}, {Kind: "canvas_version", ID: pkg.Manifest.Version, Name: pkg.Manifest.Version}}
	perms := canvas.ManifestPermissions(pkg.Manifest)
	add := func(kind string, values []string) {
		for _, value := range values {
			objects = append(objects, wf.HoldObject{Kind: kind, ID: value, Name: value})
		}
	}
	add("canvas_read", perms.Reads)
	add("canvas_write", perms.Writes)
	add("canvas_event", perms.Events)
	add("canvas_origin", perms.ExternalOrigins)
	if perms.SharedState {
		objects = append(objects, wf.HoldObject{Kind: "canvas_state", ID: "shared_state"})
	}
	return reviewCanvas(ctx, req.Review, task, req.Agent, objects, binding)
}
