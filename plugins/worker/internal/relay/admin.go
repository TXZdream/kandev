package relay

import (
	"encoding/json"
	"fmt"
	"net/http"
	"time"

	"github.com/kdlbs/kandev/plugins/worker/internal/wire"
)

func (r *Relay) Configure(origin, token string) error {
	if !wire.ValidOrigin(origin) || len(token) != 64 {
		return denied
	}
	r.origin = origin
	r.token = token
	return nil
}

func (r *Relay) Admin(w http.ResponseWriter, q *http.Request) {
	if q.Method != "POST" {
		http.Error(w, "POST only", 405)
		return
	}
	switch q.URL.Path {
	case "/challenge":
		c, e := r.challenge(q.FormValue("id"))
		if e == nil {
			json.NewEncoder(w).Encode(c)
			return
		}
	case "/confirm":
		var c wire.Receipt
		if json.Unmarshal([]byte(q.FormValue("receipt")), &c) == nil && r.confirm(c) == nil {
			fmt.Fprintln(w, "confirmed")
			return
		}
	case "/bind":
		if r.Bind(q.FormValue("id")) == nil {
			fmt.Fprintln(w, "bound")
			return
		}
	case "/invite":
		token, e := r.Invite(q.FormValue("workspace"))
		if e == nil {
			fmt.Fprintln(w, token)
			return
		}
	case "/revoke":
		if r.Revoke(q.FormValue("id")) == nil {
			fmt.Fprintln(w, "revoked")
			return
		}
	case "/list":
		r.mu.Lock()
		defer r.mu.Unlock()
		rows, e := r.db.Query("SELECT id,name,workspace,last,revoked,EXISTS(SELECT 1 FROM operations WHERE device=id AND done=0),key FROM devices")
		if e != nil {
			break
		}
		defer rows.Close()
		for rows.Next() {
			var id, name, workspace string
			var last int64
			var revoked, busy bool
			var key []byte
			if rows.Scan(&id, &name, &workspace, &last, &revoked, &busy, &key) != nil {
				break
			}
			status := "offline"
			if revoked {
				status = "revoked"
			} else if s := r.live[id]; s != nil && !s.IsClosed() {
				status = "online"
				if busy {
					status = "busy"
				}
			}
			json.NewEncoder(w).Encode(map[string]any{"id": id, "name": name, "workspace": workspace, "status": status, "last_contact": time.Unix(last, 0).UTC(), "fingerprint": wire.Sum(key)})
		}
		return
	default:
		http.NotFound(w, q)
		return
	}
	http.Error(w, "administration failed", 400)
}
