package worker

import (
	"context"
	"crypto/ed25519"
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"github.com/gorilla/websocket"
	"github.com/kdlbs/kandev/plugins/worker/internal/wire"
)

type Device struct {
	ID, Origin string
	Private    ed25519.PrivateKey
}

func (d *Device) dial(ctx context.Context, h wire.Hello, dialer *websocket.Dialer) (*websocket.Conn, error) {
	if !wire.ValidServer(d.Origin) || len(d.Private) != 64 {
		return nil, errors.New("invalid device configuration")
	}
	ws, _, e := dialer.DialContext(ctx, "wss"+strings.TrimPrefix(d.Origin, "https")+"/v1/connect", nil)
	if e != nil {
		return nil, e
	}
	ws.SetReadLimit(4096)
	ws.SetReadDeadline(time.Now().Add(15 * time.Second))
	var challenge, id string
	h.ID = d.ID
	h.Key = d.Private.Public().(ed25519.PublicKey)
	if ws.ReadJSON(&challenge) == nil {
		h.Signature = ed25519.Sign(d.Private, h.Message(d.Origin, challenge))
		if ws.WriteJSON(h) == nil && ws.ReadJSON(&id) == nil {
			if id == "" && d.ID == "" && strings.HasSuffix(d.Origin, wire.ManagedPrefix) {
				ws.Close()
				return nil, errPending
			}
			if len(id) != 64 || (d.ID != "" && d.ID != id) {
				ws.Close()
				return nil, errors.New("unrecognized device")
			}

			if d.ID == "" {
				d.ID = id
			}
			return ws, nil
		}
	}
	ws.Close()
	return nil, errors.New("device authentication failed")
}

func Register(ctx context.Context, dir, origin, name, invite string, dialer *websocket.Dialer) (string, error) {
	_, key, e := ed25519.GenerateKey(nil)
	if e != nil {
		return "", e
	}
	d := Device{Origin: origin, Private: key}
	path := filepath.Join(dir, "device.json")
	file, e := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if e != nil {
		return "", e
	}
	defer file.Close()
	ws, e := d.dial(ctx, wire.Hello{Name: name, Invite: invite}, dialer)
	if e != nil {
		os.Remove(path)
		return "", e
	}
	ws.Close()
	if e = json.NewEncoder(file).Encode(d); e != nil {
		return "", e
	}
	return d.ID, file.Sync()
}

func Load(dir string) (*Device, error) {
	b, e := os.ReadFile(filepath.Join(dir, "device.json"))
	if e != nil {
		return nil, e
	}
	var d Device
	if json.Unmarshal(b, &d) != nil || len(d.ID) != 64 || len(d.Private) != 64 {
		return nil, errors.New("invalid device file")
	}
	return &d, nil
}

func (d *Device) Serve(ctx context.Context, h http.Handler, dialer *websocket.Dialer) error {
	ws, e := d.dial(ctx, report(d.Origin), dialer)
	if e != nil {
		return e
	}
	defer ws.Close()
	s, e := wire.Session(ws, false)
	if e != nil {
		return e
	}
	defer s.Close()
	cancel := context.AfterFunc(ctx, func() { s.Close() })
	defer cancel()
	if handler, ok := h.(*Handler); ok {
		lock, err := os.OpenFile(filepath.Join(handler.dir, "connected"), os.O_CREATE|os.O_RDWR, 0600)
		if err != nil {
			return err
		}
		defer lock.Close()
		defer handler.native.Disconnect()
		if err = syscall.Flock(int(lock.Fd()), syscall.LOCK_EX|syscall.LOCK_NB); err != nil {
			return err
		}
	}
	server := &http.Server{Handler: h, ReadHeaderTimeout: 15 * time.Second}
	defer server.Close()
	return server.Serve(s)
}
