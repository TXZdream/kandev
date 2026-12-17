package wire

import (
	"crypto/ed25519"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/url"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/gorilla/websocket"
	"github.com/hashicorp/yamux"
)

const ManagedPrefix = "/api/worker-relay"

func ProfileID(device string) string {
	return uuid.NewSHA1(uuid.NameSpaceOID, []byte("kandev-worker:"+device)).String()
}
func ValidServer(s string) bool { return ValidOrigin(strings.TrimSuffix(s, ManagedPrefix)) }

const Lease = "X-Kandev-Worker-Lease"
const Limit = 256 << 20

type Hello struct {
	ID, Name, Invite string
	Version, Tools   string `json:",omitempty"`
	Key, Signature   []byte
}

type Proof struct {
	Origin, Challenge, ID, Name, InviteHash string
	Version, Tools                          string `json:",omitempty"`
	Key                                     []byte
}

func (h Hello) Message(origin, nonce string) []byte {
	b, _ := json.Marshal(Proof{origin, nonce, h.ID, h.Name, Hash(h.Invite), h.Version, h.Tools, h.Key})
	return append([]byte("kandev-worker-v1:"), b...)
}

func (h Hello) Valid(origin, nonce string) bool {
	return len(h.Key) == ed25519.PublicKeySize && ed25519.Verify(h.Key, h.Message(origin, nonce), h.Signature)
}

func Random() string       { b := make([]byte, 32); rand.Read(b); return hex.EncodeToString(b) }
func Hash(s string) string { return Sum([]byte(s)) }
func Sum(b []byte) string  { d := sha256.Sum256(b); return hex.EncodeToString(d[:]) }
func ValidOrigin(s string) bool {
	u, e := url.Parse(s)
	return e == nil && u.Scheme == "https" && u.Hostname() != "" && u.User == nil && s == "https://"+u.Host
}

type socket struct {
	*websocket.Conn
	reader io.Reader
}

func (s *socket) Read(b []byte) (int, error) {
	for {
		if s.reader == nil {
			kind, r, e := s.NextReader()
			if e != nil {
				return 0, e
			}
			if kind != websocket.BinaryMessage {
				return 0, errors.New("binary frame required")
			}
			s.reader = r
		}
		n, e := s.reader.Read(b)
		if e != io.EOF {
			return n, e
		}
		s.reader = nil
		if n > 0 {
			return n, nil
		}
	}
}

func (s *socket) Write(b []byte) (int, error) {
	if e := s.WriteMessage(websocket.BinaryMessage, b); e != nil {
		return 0, e
	}
	return len(b), nil
}

func Session(ws *websocket.Conn, cloud bool) (*yamux.Session, error) {
	ws.SetReadDeadline(time.Time{})
	ws.SetWriteDeadline(time.Time{})
	ws.SetReadLimit(1 << 20)
	cfg := yamux.DefaultConfig()
	cfg.KeepAliveInterval = 15 * time.Second
	cfg.StreamOpenTimeout = 12 * time.Second
	cfg.LogOutput = io.Discard
	conn := &socket{Conn: ws}
	if cloud {
		return yamux.Client(conn, cfg)
	}
	return yamux.Server(conn, cfg)
}
