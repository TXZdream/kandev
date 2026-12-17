package workeradmin

import (
	"context"
	"github.com/kandev/kandev/internal/auth/authn"
	"slices"
	"strings"
	"time"

	"github.com/kdlbs/kandev/plugins/worker/managed"
)

const revokedState = "revoked"
const nativeMode = "executor"

type agentMachine struct {
	managed.Machine
	Agents []string `json:"agents"`
	Native bool     `json:"native"`
	Failed []string `json:"failed,omitempty"`
}

func workerAgents(tools string, enabled func(string) bool) []string {
	ids := map[string]string{"codex": "codex-acp", "claude": "claude-acp", "agy": "antigravity-acp", "gemini": "gemini", "opencode": "opencode-acp"}
	out := []string{}
	for _, tool := range strings.Fields(tools) {
		if id := ids[tool]; id != "" && enabled != nil && enabled(id) && !slices.Contains(out, id) {
			out = append(out, id)
		}
	}
	return out
}

func (m *Manager) project(ctx context.Context, s scope, d managed.Machine) agentMachine {
	row := agentMachine{Machine: d}
	if d.State == revokedState || !d.Linked {
		return row
	}
	p, e := m.tasks.GetExecutorProfile(ctx, managed.ProfileID(d.ID))
	if e != nil || p.OwnerUserID != s.owner || p.Config[deviceKey] != d.ID {
		return row
	}
	row.Profile = p.ID
	row.Name = p.Name
	row.Failed = m.failed[d.ID]
	row.Native = p.Config["auth_mode"] == nativeMode
	row.Agents = workerAgents(d.Tools, m.enabledAgent)
	return row
}

func (m *Manager) SetAgentDiscovery(enabled func(string) bool, seed func(context.Context, string) error, ownerIdentity func(context.Context, string) (authn.Identity, bool)) {
	m.ownerIdentity = ownerIdentity
	m.enabledAgent = enabled
	m.seed = seed
	m.failed = make(map[string][]string)
}

func (m *Manager) onReport(workspace, owner, id string) {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if m.ownerIdentity == nil {
		return
	}
	actor, ok := m.ownerIdentity(ctx, owner)
	if !ok || actor.UserID != owner || !actor.IsAdmin() || (m.multiTenant && !actor.Instance) {
		return
	}
	ctx = authn.WithIdentity(ctx, actor)
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.seed == nil || m.state(ctx) != ready || !m.tasks.PrivateWorkerWorkspace(ctx, workspace, owner) {
		return
	}
	devices, err := m.relay.Machines(workspace, owner)
	if err != nil {
		return
	}
	for _, d := range devices {
		if d.ID == id {
			m.seedDevice(ctx, scope{workspace, owner}, d)
			return
		}
	}
}

func (m *Manager) seedDevice(ctx context.Context, s scope, d managed.Machine) {
	if m.seed == nil || d.State == "offline" || d.State == revokedState {
		return
	}
	row := m.project(ctx, s, d)
	delete(m.failed, d.ID)
	for _, id := range row.Agents {
		if m.seed(ctx, id) != nil {
			m.failed[d.ID] = append(m.failed[d.ID], id)
		}
	}
}
