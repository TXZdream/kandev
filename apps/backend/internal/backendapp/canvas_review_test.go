package backendapp

import (
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/kandev/kandev/internal/canvas"
	mcphandlers "github.com/kandev/kandev/internal/mcp/handlers"
	mcpscope "github.com/kandev/kandev/internal/mcp/scope"
	"github.com/kandev/kandev/internal/plugins/manifest"
	"github.com/kandev/kandev/internal/plugins/webapp"
	"github.com/kandev/kandev/internal/task/models"
)

func TestCanvasReviewRequiresSamePackageAndAuthority(t *testing.T) {
	ctx := mcpscope.WithPrincipal(t.Context(), mcpscope.Principal{WorkspaceID: "w", CallerTaskID: "t", CallerSessionID: "s"})
	task := &models.Task{WorkspaceID: "w", ID: "t", Title: "Launch"}
	item := &canvas.Canvas{ID: "c", Title: "Progress"}
	req := mcphandlers.CanvasPublishRequest{Agent: mcphandlers.CanvasAgentContext{ExecutionID: "e", SessionID: "s", TaskID: "t"}, Review: mcphandlers.CanvasReview{Preview: true}}
	pkg := &webapp.Package{Digest: "original", Manifest: &manifest.Manifest{Version: "1.0.0", BaseURL: "https://example.org"}}
	binding := canvasBinding{Owner: "owner"}
	check := func() (*mcphandlers.CanvasApproval, error) {
		return reviewCanvasPackage(ctx, task, item, req, pkg, binding)
	}
	approval, err := check()
	require.NoError(t, err)
	require.Equal(t, "https://example.org", approval.Affected[2].Name)
	req.Review = mcphandlers.CanvasReview{Approved: approval}
	result, err := check()
	require.NoError(t, err)
	require.Nil(t, result)
	pkg.Digest = "replacement"
	_, err = check()
	require.Error(t, err)
	pkg.Digest = "original"
	binding.Authority.GrantGeneration++
	_, err = check()
	require.Error(t, err)
	binding.Authority.GrantGeneration--
	item.PendingRelease = &canvas.ReleaseMetadata{ID: "other"}
	_, err = check()
	require.Error(t, err)
	item.PendingRelease = nil
	task.WorkspaceID = "other"
	_, err = check()
	require.Error(t, err)
}
