package relay

import (
	"bytes"
	"database/sql"
	"github.com/kdlbs/kandev/plugins/worker/internal/wire"
	"strings"
	"time"
)

const managedSchema = `
CREATE TABLE IF NOT EXISTS native_ops(op TEXT PRIMARY KEY,device TEXT,session TEXT,digest TEXT,scope TEXT,agent TEXT,generation TEXT,workspace TEXT);
CREATE TABLE IF NOT EXISTS pairing(id TEXT PRIMARY KEY,workspace TEXT NOT NULL,owner TEXT NOT NULL,expiry INTEGER NOT NULL,name TEXT DEFAULT '',key BLOB,device TEXT UNIQUE,linked INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS reports(device TEXT PRIMARY KEY,version TEXT,tools TEXT);`

type Pairing struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Fingerprint string `json:"fingerprint"`
	Expires     int64  `json:"expires"`
}
type Machine struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	State   string `json:"state"`
	Last    int64  `json:"last"`
	Busy    bool   `json:"busy"`
	Linked  bool   `json:"linked"`
	Version string `json:"version"`
	Tools   string `json:"tools"`
	Profile string `json:"profile,omitempty"`
}

func (r *Relay) Invitation(ws, owner string) (Pairing, error) {
	p := Pairing{ID: wire.Random(), Expires: time.Now().Add(10 * time.Minute).Unix()}
	if owner == "" || !namePattern.MatchString(ws) {
		return Pairing{}, denied
	}
	tx, e := r.db.Begin()
	if e != nil {
		return Pairing{}, e
	}
	defer tx.Rollback()
	if _, e = tx.Exec("DELETE FROM pairing WHERE device IS NULL AND (expiry<=? OR (workspace=? AND owner=?))", time.Now().Unix(), ws, owner); e != nil {
		return Pairing{}, e
	}
	if _, e = tx.Exec("INSERT INTO pairing(id,workspace,owner,expiry) VALUES(?,?,?,?)", p.ID, ws, owner, p.Expires); e != nil {
		return Pairing{}, e
	}
	return p, tx.Commit()
}
func (r *Relay) Pending(ws, owner string) (*Pairing, error) {
	var p Pairing
	var key []byte
	e := r.db.QueryRow("SELECT id,name,expiry,key FROM pairing WHERE workspace=? AND owner=? AND device IS NULL AND expiry>?", ws, owner, time.Now().Unix()).Scan(&p.ID, &p.Name, &p.Expires, &key)
	if e == sql.ErrNoRows {
		return nil, nil
	}
	if len(key) > 0 {
		p.Fingerprint = wire.Sum(key)
	}
	return &p, e
}
func (r *Relay) Cancel(ws, owner, id string) error {
	_, e := r.db.Exec("DELETE FROM pairing WHERE id=? AND workspace=? AND owner=? AND device IS NULL", id, ws, owner)
	return e
}

// A candidate proves key possession on every poll. The invitation identifier
// alone cannot allocate a device or replace a candidate selected for review.
func (r *Relay) candidate(h wire.Hello) (string, error) {
	if !namePattern.MatchString(h.Name) || len(h.Key) != 32 {
		return "", denied
	}
	tx, e := r.db.Begin()
	if e != nil {
		return "", e
	}
	defer tx.Rollback()
	var key []byte
	var device, name string
	var expiry int64
	if tx.QueryRow("SELECT key,name,expiry,coalesce(device,'') FROM pairing WHERE id=?", h.Invite).Scan(&key, &name, &expiry, &device) != nil {
		return "", denied
	}
	if len(key) > 0 && (!bytes.Equal(key, h.Key) || name != h.Name) {
		return "", denied
	}
	if device != "" {
		var active int
		if tx.QueryRow("SELECT 1 FROM devices WHERE id=? AND revoked=0", device).Scan(&active) != nil {
			return "", denied
		}
		return device, nil
	}
	if expiry <= time.Now().Unix() {
		return "", denied
	}
	if len(key) == 0 {
		if _, e = tx.Exec("UPDATE pairing SET key=?,name=? WHERE id=?", h.Key, h.Name, h.Invite); e != nil {
			return "", e
		}
	}
	return "", tx.Commit()
}

func (r *Relay) Approve(ws, owner, id, fp string) (string, error) {
	tx, e := r.db.Begin()
	if e != nil {
		return "", e
	}
	defer tx.Rollback()
	var key []byte
	var name, device string
	var expiry int64
	e = tx.QueryRow("SELECT key,name,expiry,coalesce(device,'') FROM pairing WHERE id=? AND workspace=? AND owner=?", id, ws, owner).Scan(&key, &name, &expiry, &device)
	if e != nil || len(key) != 32 || wire.Sum(key) != fp {
		return "", denied
	}
	if device != "" {
		var active int
		if tx.QueryRow("SELECT 1 FROM devices WHERE id=? AND revoked=0", device).Scan(&active) != nil {
			return "", denied
		}
		return device, nil
	}
	if expiry <= time.Now().Unix() {
		return "", denied
	}
	device = wire.Random()
	if _, e = tx.Exec("INSERT INTO devices(id,name,workspace,key) VALUES(?,?,?,?)", device, name, ws, key); e != nil {
		return "", e
	}
	if _, e = tx.Exec("UPDATE pairing SET device=? WHERE id=?", device, id); e != nil {
		return "", e
	}
	return device, tx.Commit()
}
func (r *Relay) Linked(ws, owner, id string) error {
	_, e := r.db.Exec("UPDATE pairing SET linked=1 WHERE workspace=? AND owner=? AND device=?", ws, owner, id)
	return e
}
func (r *Relay) Machines(ws, owner string) ([]Machine, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	rows, e := r.db.Query(`SELECT d.id,d.name,d.last,d.revoked,p.linked,
 EXISTS(SELECT 1 FROM operations WHERE device=d.id AND done=0),
 coalesce(b.version,''),coalesce(b.tools,'')
 FROM devices d JOIN pairing p ON p.device=d.id LEFT JOIN reports b ON b.device=d.id
 WHERE d.workspace=? AND p.owner=? ORDER BY d.name,d.id`, ws, owner)
	if e != nil {
		return nil, e
	}
	defer rows.Close()
	out := []Machine{}
	for rows.Next() {
		var m Machine
		var revoked bool
		if e = rows.Scan(&m.ID, &m.Name, &m.Last, &revoked, &m.Linked, &m.Busy, &m.Version, &m.Tools); e != nil {
			return nil, e
		}
		s := r.live[m.ID]
		switch {
		case revoked:
			m.State = "revoked"
		case s == nil || s.IsClosed():
			m.State = "offline"
		case m.Busy:
			m.State = "busy"
		default:
			m.State = "online"
		}
		out = append(out, m)
	}
	return out, rows.Err()
}
func (r *Relay) report(h wire.Hello) {
	if !namePattern.MatchString(h.Version) {
		return
	}
	var tools []string
	for _, k := range strings.Fields(h.Tools) {
		switch k {
		case "codex", "claude", "gemini", "opencode", "agy":
			tools = append(tools, k)
		}
	}
	r.db.Exec("INSERT OR REPLACE INTO reports VALUES(?,?,?)", h.ID, h.Version, strings.Join(tools, " "))
}

// OnReport installs a host observer before exposing the managed listener.
func (r *Relay) OnReport(fn func(workspace, owner, device string)) { r.onReport = fn }

func (r *Relay) notifyReport(id string) {
	if r.onReport == nil {
		return
	}
	var ws, owner string
	if err := r.db.QueryRow("SELECT workspace,owner FROM pairing WHERE device=? AND linked=1", id).Scan(&ws, &owner); err == nil {
		r.onReport(ws, owner, id)
	}
}
