package relay

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"io"
	"net/http"
	"regexp"
	"time"

	"github.com/kdlbs/kandev/plugins/worker/internal/wire"
)

var codePattern = regexp.MustCompile(`^[A-Z0-9]{4,6}-[A-Z0-9]{4,6}$`)
var tokenPattern = regexp.MustCompile("^[a-f0-9]{64}$")

type NativeLaunch struct {
	Installation, Device, Profile, Operation, Task, Session, Digest, Agent string
	ManagedCredentials                                                     bool
}

func (r *Relay) Auth(ctx context.Context, installation, ws, owner, id string, q wire.Auth) (wire.AuthState, error) {
	if q.Agent == "" || wire.NativeAgent(q.Agent) != q.Agent {
		return wire.AuthState{}, denied
	}
	r.authMu.Lock()
	defer r.authMu.Unlock()
	s := r.session(id)
	var version string
	var busy bool
	err := r.db.QueryRow(`SELECT coalesce(b.version,''), EXISTS(SELECT 1 FROM operations WHERE device=d.id AND done=0)
 FROM devices d JOIN pairing p ON d.id=p.device LEFT JOIN reports b ON b.device=d.id
 WHERE d.id=? AND d.workspace=? AND p.owner=? AND d.revoked=0 AND p.linked=1 AND EXISTS(SELECT 1 FROM settings WHERE installation=?)`, id, ws, owner, installation).Scan(&version, &busy)
	if err != nil {
		return wire.AuthState{}, denied
	}
	if s == nil {
		return wire.AuthState{State: "offline"}, nil
	}
	if version != "0.4.0" {
		return wire.AuthState{State: "upgrade"}, nil
	}
	if busy {
		return wire.AuthState{State: "busy"}, nil
	}
	q.Scope = wire.Hash(installation + "\x00" + ws + "\x00" + owner + "\x00" + id)
	ctx, cancel := context.WithTimeout(ctx, 18*time.Second)
	defer cancel()
	b, _ := json.Marshal(q)
	req, _ := http.NewRequestWithContext(ctx, "POST", "http://worker/native", bytes.NewReader(b))
	resp, e := transport(s).RoundTrip(req)
	if e != nil {
		return wire.AuthState{}, denied
	}
	defer resp.Body.Close()
	var out wire.AuthState
	if resp.StatusCode != 200 || json.NewDecoder(io.LimitReader(resp.Body, 1024)).Decode(&out) != nil || s != r.session(id) {
		return wire.AuthState{}, denied
	}
	switch out.State {
	case "ready", "invalid":
		if !tokenPattern.MatchString(out.Generation) {
			return wire.AuthState{}, denied
		}
	case "waiting", "device":
		if !tokenPattern.MatchString(out.Attempt) {
			return wire.AuthState{}, denied
		}
	case "missing", "failed", "busy", "signed_out", "expired", "stale", "unsupported":
	default:
		return wire.AuthState{}, denied
	}
	if out.State != "device" || q.Agent != "codex" || !codePattern.MatchString(out.Code) {
		out.Code = ""
	}
	return out, nil
}

// PrepareNative pins the generation before the existing provider reserves its operation.
func (r *Relay) PrepareNative(ctx context.Context, ws, owner string, l NativeLaunch) error {
	agent := wire.NativeAgent(l.Agent)
	if agent == "" || l.Profile != wire.ProfileID(l.Device) || l.Operation == "" || l.Digest == "" {
		return denied
	}
	res, e := r.Auth(ctx, l.Installation, ws, owner, l.Device, wire.Auth{Agent: agent, Action: "launch"})
	if e != nil || res.State != "ready" {
		return denied
	}
	scope := wire.Hash(l.Installation + "\x00" + ws + "\x00" + owner + "\x00" + l.Device)
	_, e = r.db.Exec("INSERT OR IGNORE INTO native_ops VALUES (?,?,?,?,?,?,?,?)", l.Operation, l.Device, l.Session, l.Digest, scope, agent, res.Generation, ws)
	if e != nil {
		return e
	}
	var n int
	return r.db.QueryRow("SELECT 1 FROM native_ops WHERE op=? AND device=? AND session=? AND digest=? AND scope=? AND agent=? AND generation=? AND workspace=?", l.Operation, l.Device, l.Session, l.Digest, scope, agent, res.Generation, ws).Scan(&n)
}

func (r *Relay) nativeBinding(a wire.Identity) (*wire.NativeBinding, error) {
	var b wire.NativeBinding
	var id, session, digest, ws, version string
	e := r.db.QueryRow(`SELECT n.device,n.session,n.digest,n.workspace,n.scope,n.agent,n.generation,coalesce(b.version,'')
 FROM native_ops n LEFT JOIN reports b ON b.device=n.device WHERE n.op=?`, a.Operation).Scan(&id, &session, &digest, &ws, &b.Scope, &b.Agent, &b.Generation, &version)
	if e == sql.ErrNoRows {
		return nil, nil
	}
	if e != nil || id != a.Device || session != a.Session || digest != a.Digest || ws != a.Workspace || version != "0.4.0" {
		return nil, denied
	}
	return &b, nil
}
