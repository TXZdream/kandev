package workeradmin

import (
	"context"
	"errors"
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/kandev/kandev/internal/auth/authn"
	taskservice "github.com/kandev/kandev/internal/task/service"
	"github.com/kdlbs/kandev/plugins/worker/managed"
)

var errDenied = errors.New("worker unavailable")

const deviceKey = "worker_id"

type request struct{ ID, Name, Fingerprint, Receipt, Agent, Operation, Attempt string }
type scope struct{ workspace, owner string }

func (m *Manager) MountAdmin(router *gin.Engine) {
	g := router.Group("/api/v1/workspaces/:id/workers", authn.RequireRealIdentity(), authn.RequireAdmin())
	g.GET("", m.handle)
	g.POST("/:action", m.handle)
}
func (m *Manager) authorized(ctx context.Context, s scope, id authn.Identity) bool {
	return m.enabled && m.tasks != nil && (!m.multiTenant || id.Instance) && browserAdmin(id) && m.tasks.PrivateWorkerWorkspace(ctx, s.workspace, s.owner)
}

func browserAdmin(id authn.Identity) bool {
	return id.SessionID != "" && id.TokenID == "" && !id.Synthetic && id.IsAdmin()
}

func (m *Manager) handle(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	ctx := c.Request.Context()
	id, _ := authn.FromGin(c)
	s := scope{c.Param("id"), id.UserID}
	if !m.authorized(ctx, s, id) {
		c.AbortWithStatus(http.StatusForbidden)
		return
	}
	var in request
	action := c.Param("action")
	if action != "" && !bindMutation(c, &in) {
		return
	}
	if action == "native" {
		m.native(c, s, in)
		return
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	out := gin.H{}
	if action != "" && m.mutate(ctx, s, action, in, out) != nil {
		c.AbortWithStatus(http.StatusConflict)
		return
	}
	mode := m.state(ctx)
	out["mode"] = mode
	if mode == ready && m.inventory(ctx, s, out) != nil {
		c.AbortWithStatus(http.StatusServiceUnavailable)
		return
	}
	c.JSON(http.StatusOK, out)
}

func (m *Manager) inventory(ctx context.Context, s scope, out gin.H) error {
	p, err := m.relay.Pending(s.workspace, s.owner)
	if err != nil {
		return err
	}
	if p != nil {
		out["pending"] = p
		out["command"] = m.command(p.ID)
	}
	devices, err := m.relay.Machines(s.workspace, s.owner)
	if err != nil {
		return err
	}
	rows := make([]agentMachine, 0, len(devices))
	for _, d := range devices {
		rows = append(rows, m.project(ctx, s, d))
	}
	out["devices"] = rows
	if m.gitlab != nil {
		cfg, e := m.gitlab.GetConfigForWorkspace(ctx, s.workspace)
		if e == nil && cfg != nil {
			out["gitlabProfile"] = cfg.WorkerProfileID
		}
	}
	return nil
}

func (m *Manager) mutate(ctx context.Context, s scope, action string, in request, out gin.H) error {
	if action == "setup" {
		return m.setup(ctx)
	}
	if m.state(ctx) != ready {
		return errDenied
	}
	r := m.relay
	switch action {
	case "invite":
		_, err := r.Invitation(s.workspace, s.owner)
		return err
	case "cancel":
		return r.Cancel(s.workspace, s.owner, in.ID)
	case "approve":
		id, err := r.Approve(s.workspace, s.owner, in.ID, in.Fingerprint)
		if err != nil {
			return err
		}
		in.ID = id
		action = "retry"
	}
	devices, err := r.Machines(s.workspace, s.owner)
	if err != nil {
		return err
	}
	for _, d := range devices {
		if d.ID == in.ID {
			return m.change(ctx, s, action, in, d, out)
		}
	}
	return errDenied
}

func (m *Manager) change(ctx context.Context, s scope, action string, in request, d managed.Machine, out gin.H) error {
	if d.State == revokedState {
		return m.cleanup(action, d.ID, in.Receipt, out)
	}
	if action == "revoke" {
		return m.relay.Revoke(d.ID)
	}
	id := taskservice.ManagedWorkerID(d.ID)
	p, err := m.tasks.GetExecutorProfile(ctx, id)
	if err == nil && (p.OwnerUserID != s.owner || p.Config[deviceKey] != d.ID) {
		return errDenied
	}
	switch action {
	case "rename":
		name := strings.TrimSpace(in.Name)
		if err != nil || name == "" || len(name) > 128 {
			return errDenied
		}
		_, err = m.tasks.UpdateExecutorProfile(ctx, id, &taskservice.UpdateExecutorProfileRequest{Name: &name})
		return err
	case "retry":
		return m.linkDevice(ctx, s, d, err != nil)
	case "profiles":
		if err != nil || !d.Linked {
			return errDenied
		}
		m.seedDevice(ctx, s, d)
		return nil
	}
	return errDenied
}

func (m *Manager) create(ctx context.Context, s scope, d managed.Machine) error {
	executors, err := m.tasks.ListExecutors(ctx)
	if err != nil {
		return err
	}
	for _, e := range executors {
		p := e.Provider
		if p != nil && p.Available && p.InstallationID == m.installation && p.Identity == taskservice.WorkerIdentity {
			_, err = m.tasks.CreateExecutorProfile(ctx, &taskservice.CreateExecutorProfileRequest{
				ExecutorID: e.ID, OwnerUserID: s.owner, ManagedWorkerProfileID: taskservice.ManagedWorkerID(d.ID),
				Name: d.Name + " · " + d.ID[:6], Config: map[string]string{deviceKey: d.ID},
			})
			return err
		}
	}
	return errDenied
}

func (m *Manager) cleanup(action, id, receipt string, out gin.H) error {
	switch action {
	case "challenge":
		challenge, err := m.relay.Challenge(id)
		out["challenge"] = challenge
		return err
	case "confirm":
		return m.relay.Confirm(id, receipt)
	}
	return errDenied
}

// Browser origins are checked by the shared CORS middleware. The relay URL is for devices.
func bindMutation(c *gin.Context, in *request) bool {
	if c.GetHeader("X-Kandev-Worker-Admin") != "1" {
		c.AbortWithStatus(http.StatusForbidden)
		return false
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 8192)
	if c.ShouldBindJSON(in) != nil {
		c.AbortWithStatus(http.StatusBadRequest)
		return false
	}
	return true
}

func (m *Manager) linkDevice(ctx context.Context, s scope, d managed.Machine, missing bool) error {
	if missing {
		if d.Linked {
			return errDenied
		}
		if err := m.create(ctx, s, d); err != nil {
			return err
		}
	}
	if err := m.relay.Linked(s.workspace, s.owner, d.ID); err != nil {
		return err
	}
	d.Linked = true
	m.seedDevice(ctx, s, d)
	return nil
}
