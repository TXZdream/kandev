package workeradmin

import (
	"context"
	"net/http"
	"slices"

	"github.com/gin-gonic/gin"
	"github.com/kandev/kandev/internal/auth/authn"
	"github.com/kdlbs/kandev/plugins/worker/managed"
)

func (m *Manager) activeRelay(ctx context.Context) (*managed.Server, string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.state(ctx) != ready {
		return nil, ""
	}
	return m.relay, m.installation
}

func (m *Manager) native(c *gin.Context, s scope, in request) {
	ctx := c.Request.Context()
	r, installation := m.activeRelay(ctx)
	if r == nil {
		c.AbortWithStatus(http.StatusConflict)
		return
	}
	p, e := m.tasks.GetExecutorProfile(ctx, in.ID)
	if e != nil || p.OwnerUserID != s.owner || p.ID != managed.ProfileID(p.Config[deviceKey]) || p.Config["auth_mode"] != nativeMode {
		c.AbortWithStatus(http.StatusForbidden)
		return
	}
	switch in.Operation {
	case "status", "login", "cancel", "logout", "device":
	default:
		c.AbortWithStatus(http.StatusBadRequest)
		return
	}
	if in.Operation == "login" || in.Operation == "device" {
		in.Attempt = managed.Random()
	}
	out, e := r.Auth(ctx, installation, s.workspace, s.owner, p.Config[deviceKey], managed.Auth{Action: in.Operation, Agent: in.Agent, Attempt: in.Attempt})
	id, _ := authn.FromGin(c)
	if e != nil || !m.authorized(ctx, s, id) {
		c.AbortWithStatus(http.StatusConflict)
		return
	}
	c.JSON(http.StatusOK, out)
}

func (m *Manager) prepareNative(ctx context.Context, l managed.NativeLaunch) error {
	r, installation := m.activeRelay(ctx)
	if r == nil || installation != l.Installation {
		return errDenied
	}
	p, e := m.tasks.GetExecutorProfile(ctx, l.Profile)
	if e != nil || p.Config[deviceKey] != l.Device || l.Profile != managed.ProfileID(l.Device) || (p.Config["auth_mode"] == nativeMode) == l.ManagedCredentials {
		return errDenied
	}
	task, e := m.tasks.GetTask(ctx, l.Task)
	if e != nil || !m.tasks.PrivateWorkerWorkspace(ctx, task.WorkspaceID, p.OwnerUserID) {
		return errDenied
	}
	return m.checkDevice(ctx, r, scope{task.WorkspaceID, p.OwnerUserID}, l)
}
func (m *Manager) checkDevice(ctx context.Context, r *managed.Server, s scope, l managed.NativeLaunch) error {
	devices, e := r.Machines(s.workspace, s.owner)
	if e != nil {
		return errDenied
	}
	for _, d := range devices {
		if d.ID != l.Device || !d.Linked || d.State != "online" {
			continue
		}
		if !slices.Contains(workerAgents(d.Tools, m.enabledAgent), l.Agent) {
			return errDenied
		}
		if l.ManagedCredentials {
			return nil
		}
		return r.PrepareNative(ctx, s.workspace, s.owner, l)
	}
	return errDenied
}
