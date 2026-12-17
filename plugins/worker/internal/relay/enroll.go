package relay

import (
	"bytes"
	"context"
	"database/sql"
	"errors"
	"net/http"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/gorilla/websocket"
	"github.com/hashicorp/yamux"
	"github.com/kdlbs/kandev/plugins/worker/internal/wire"
	_ "github.com/mattn/go-sqlite3"
)

type Relay struct {
	onReport      func(workspace, owner, device string)
	authMu        sync.Mutex
	db            *sql.DB
	mu            sync.Mutex
	live          map[string]*yamux.Session
	origin, token string
}

var namePattern = regexp.MustCompile("^[a-zA-Z0-9_.-]{1,64}$")
var denied = errors.New("worker unavailable")

func Open(dir string) (*Relay, error) {
	db, err := sql.Open("sqlite3", filepath.Join(dir, "relay.db")+"?_busy_timeout=5000&_txlock=immediate")
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	_, err = db.Exec(managedSchema + `
 CREATE TABLE IF NOT EXISTS challenges(handle TEXT PRIMARY KEY,challenge TEXT,generation INTEGER,expiry INTEGER);
 CREATE TABLE IF NOT EXISTS invites(hash TEXT PRIMARY KEY,workspace TEXT,expiry INTEGER);
 CREATE TABLE IF NOT EXISTS devices(id TEXT PRIMARY KEY,name TEXT,workspace TEXT,key BLOB UNIQUE,revoked INTEGER DEFAULT 0,epoch INTEGER DEFAULT 0,last INTEGER DEFAULT 0);
 CREATE TABLE IF NOT EXISTS settings(id INTEGER PRIMARY KEY,installation TEXT);
 CREATE TABLE IF NOT EXISTS operations(handle TEXT PRIMARY KEY,device TEXT,op TEXT UNIQUE,identity TEXT,done INTEGER DEFAULT 0);
 CREATE UNIQUE INDEX IF NOT EXISTS occupied ON operations(device) WHERE done=0;
 CREATE TABLE IF NOT EXISTS leases(hash TEXT PRIMARY KEY,handle TEXT,port INTEGER,epoch INTEGER,expiry INTEGER);`)
	if err != nil {
		db.Close()
		return nil, err
	}
	return &Relay{db: db, live: map[string]*yamux.Session{}}, nil
}

func (r *Relay) Close() {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, s := range r.live {
		s.Close()
	}
	r.db.Close()
}

func (r *Relay) Invite(workspace string) (string, error) {
	if !namePattern.MatchString(workspace) {
		return "", denied
	}
	token := wire.Random()
	_, e := r.db.Exec("INSERT INTO invites VALUES(?,?,?)", wire.Hash(token), workspace, time.Now().Add(10*time.Minute).Unix())
	return token, e
}

func (r *Relay) enroll(token, name string, key []byte) (string, error) {
	if !namePattern.MatchString(name) || len(key) != 32 {
		return "", denied
	}
	tx, e := r.db.Begin()
	if e != nil {
		return "", e
	}
	defer tx.Rollback()
	var workspace string
	if tx.QueryRow("DELETE FROM invites WHERE hash=? AND expiry>? RETURNING workspace", wire.Hash(token), time.Now().Unix()).Scan(&workspace) != nil {
		return "", denied
	}
	id := wire.Random()
	if _, e = tx.Exec("INSERT INTO devices(id,name,workspace,key) VALUES(?,?,?,?)", id, name, workspace, key); e != nil {
		return "", e
	}
	return id, tx.Commit()
}

func (r *Relay) key(id string) ([]byte, error) {
	var b []byte
	e := r.db.QueryRow("SELECT key FROM devices WHERE id=? AND revoked=0", id).Scan(&b)
	return b, e
}

func (r *Relay) Revoke(id string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	res, e := r.db.Exec("UPDATE devices SET revoked=1 WHERE id=?", id)
	if e != nil {
		return e
	}
	if n, _ := res.RowsAffected(); n != 1 {
		return denied
	}
	if s := r.live[id]; s != nil {
		s.Close()
		delete(r.live, id)
	}
	return nil
}

func (r *Relay) connect(w http.ResponseWriter, req *http.Request) {
	if req.Header.Get("Origin") != "" {
		http.Error(w, "denied", 403)
		return
	}
	ws, e := (&websocket.Upgrader{}).Upgrade(w, req, nil)
	if e != nil {
		return
	}
	defer ws.Close()
	ws.SetReadLimit(4096)
	ws.SetReadDeadline(time.Now().Add(10 * time.Second))
	challenge := wire.Random()
	var h wire.Hello
	if ws.WriteJSON(challenge) != nil || ws.ReadJSON(&h) != nil || !h.Valid(r.origin, challenge) {
		return
	}
	if h.ID == "" {
		if strings.HasSuffix(r.origin, wire.ManagedPrefix) {
			id, err := r.candidate(h)
			if err == nil {
				ws.WriteJSON(id)
			}
			return
		}
		id, e := r.enroll(h.Invite, h.Name, h.Key)
		if e == nil {
			ws.WriteJSON(id)
		}
		return
	}
	s := r.attach(ws, h)
	if s == nil {
		return
	}
	defer func() {
		s.Close()
		r.mu.Lock()
		defer r.mu.Unlock()
		if r.live[h.ID] == s {
			delete(r.live, h.ID)
		}
	}()
	r.notifyReport(h.ID)
	tick := time.NewTicker(15 * time.Second)
	defer tick.Stop()
	for {
		select {
		case <-s.CloseChan():
			return
		case <-tick.C:
			if _, e := s.Ping(); e != nil {
				return
			}
			r.renew(h.ID, s)
			r.db.Exec("UPDATE devices SET last=? WHERE id=?", time.Now().Unix(), h.ID)
		}
	}
}

func (r *Relay) attach(ws *websocket.Conn, h wire.Hello) *yamux.Session {
	r.mu.Lock()
	defer r.mu.Unlock()
	b, e := r.key(h.ID)
	if e != nil || !bytes.Equal(b, h.Key) {
		return nil
	}
	if _, e = r.db.Exec("UPDATE devices SET epoch=epoch+1,last=? WHERE id=?", time.Now().Unix(), h.ID); e != nil {
		return nil
	}
	if ws.WriteJSON(h.ID) != nil {
		return nil
	}
	s, e := wire.Session(ws, true)
	if e != nil {
		return nil
	}
	if old := r.live[h.ID]; old != nil {
		old.Close()
	}
	r.report(h)
	r.live[h.ID] = s
	return s
}

func (r *Relay) renew(id string, s *yamux.Session) {
	var h string
	if r.session(id) != s || r.db.QueryRow("SELECT handle FROM operations WHERE device=? AND done=0", id).Scan(&h) != nil {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()
	call(ctx, s, wire.Request{Action: "renew", Handle: h}, nil)
}
