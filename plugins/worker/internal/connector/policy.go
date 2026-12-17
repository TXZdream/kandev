// Package connector owns the worker-only GitLab identity and project policy.
package connector

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"syscall"
	"time"

	"github.com/kdlbs/kandev/plugins/worker/internal/wire"
)

type Connector struct {
	dir    string
	client *http.Client
	writes chan struct{}
}
type Project struct {
	Path          string
	Push          bool
	CreateMR      bool `json:"create_mr"`
	ID            int64
	DefaultBranch string `json:"default_branch"`
}
type policy struct {
	Origin    string
	TokenFile string `json:"token_file"`
	Projects  []Project
	token     string
	revision  string
	username  string
}
type approval struct {
	Digest, Revision, Username string
	UserID                     int64
	IDs                        map[string]int64
}

var invalid = errors.New("gitlab_policy_denied")
var auth = errors.New("gitlab_auth_failed")
var offline = errors.New("gitlab_unavailable")
var pathPattern = regexp.MustCompile(`^[a-zA-Z0-9_][a-zA-Z0-9_.-]*(/[a-zA-Z0-9_][a-zA-Z0-9_.-]*)+$`)

func New(dir string) *Connector {
	return &Connector{dir: dir, writes: make(chan struct{}, 1), client: &http.Client{Timeout: 15 * time.Second,
		Transport:     &http.Transport{DisableCompression: true, MaxIdleConnsPerHost: 4, IdleConnTimeout: 30 * time.Second},
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}}
}
func (c *Connector) private(name string) ([]byte, error) {
	if filepath.Base(name) != name || name == "" {
		return nil, invalid
	}
	f, e := os.OpenFile(filepath.Join(c.dir, name), os.O_RDONLY|syscall.O_NOFOLLOW|syscall.O_NONBLOCK, 0)
	if e != nil {
		return nil, invalid
	}
	defer f.Close()
	st, e := f.Stat()
	if e != nil || !st.Mode().IsRegular() || st.Mode().Perm()&0077 != 0 || st.Sys().(*syscall.Stat_t).Uid != uint32(os.Geteuid()) || st.Size() > 65536 {
		return nil, invalid
	}
	return io.ReadAll(io.LimitReader(f, 65536))
}
func (c *Connector) load() (policy, string, error) {
	var p policy
	data, e := c.private("gitlab.json")
	dec := json.NewDecoder(bytes.NewReader(data))
	dec.DisallowUnknownFields()
	if e != nil || dec.Decode(&p) != nil || dec.Decode(new(any)) != io.EOF || !wire.ValidOrigin(p.Origin) || len(p.Projects) == 0 || len(p.Projects) > 50 {
		return p, "", invalid
	}
	token, e := c.private(p.TokenFile)
	p.token = strings.TrimSpace(string(token))
	if e != nil || p.token == "" || strings.ContainsAny(p.token, "\r\n") {
		return p, "", invalid
	}
	seen := map[string]bool{}
	for _, pr := range p.Projects {
		if !pathPattern.MatchString(pr.Path) || seen[pr.Path] || len(pr.Path) > 256 {
			return p, "", invalid
		}
		seen[pr.Path] = true
	}
	return p, wire.Sum(data), nil
}
func (c *Connector) account(ctx context.Context, p policy) (string, int64, error) {
	b, _, e := c.get(ctx, p, "/user", nil)
	if e != nil {
		return "", 0, e
	}
	var user struct {
		Username string
		ID       int64
	}
	if json.Unmarshal(b, &user) != nil || user.Username == "" || user.ID <= 0 {
		return "", 0, auth
	}
	return user.Username, user.ID, nil
}
func (c *Connector) verify(ctx context.Context, p policy, pr Project) (Project, error) {
	b, _, e := c.get(ctx, p, "/projects/"+url.PathEscape(pr.Path), nil)
	if e != nil {
		return pr, e
	}
	var obj struct {
		ID            int64
		Path          string `json:"path_with_namespace"`
		DefaultBranch string `json:"default_branch"`
	}
	if json.Unmarshal(b, &obj) != nil || obj.ID < 1 || obj.Path != pr.Path || (pr.ID != 0 && obj.ID != pr.ID) {
		return pr, invalid
	}
	pr.ID = obj.ID
	pr.DefaultBranch = obj.DefaultBranch
	return pr, nil
}
func (c *Connector) Approve(ctx context.Context) error {
	p, digest, e := c.load()
	if e != nil {
		return e
	}
	user, uid, e := c.account(ctx, p)
	if e != nil {
		return e
	}
	a := approval{Digest: digest, Revision: wire.Random(), Username: user, UserID: uid, IDs: map[string]int64{}}
	for _, pr := range p.Projects {
		found, e := c.verify(ctx, p, pr)
		if e != nil {
			return e
		}
		a.IDs[pr.Path] = found.ID
	}
	return persist(c.dir, "gitlab.approved", a)
}
func persist(dir, name string, v any) error {
	f, e := os.CreateTemp(dir, ".gitlab-")
	if e != nil {
		return e
	}
	defer os.Remove(f.Name())
	e = json.NewEncoder(f).Encode(v)
	if e == nil {
		e = f.Sync()
	}
	if err := f.Close(); e == nil {
		e = err
	}
	if e != nil {
		return e
	}
	return os.Rename(f.Name(), filepath.Join(dir, name))
}
func (c *Connector) authorized(ctx context.Context, rev string) (policy, error) {
	p, digest, e := c.load()
	if e != nil {
		return p, e
	}
	var a approval
	b, e := c.private("gitlab.approved")
	if e != nil || json.Unmarshal(b, &a) != nil || a.Digest != digest || a.Revision == "" || (rev != "" && a.Revision != rev) {
		return p, invalid
	}
	user, uid, e := c.account(ctx, p)
	if e != nil {
		return p, e
	}
	if uid != a.UserID || user != a.Username {
		return p, invalid
	}
	p.username = user
	p.revision = a.Revision
	for i := range p.Projects {
		pr := &p.Projects[i]
		pr.ID = a.IDs[pr.Path]
		if pr.ID <= 0 {
			return p, invalid
		}
	}
	return p, nil
}
func (c *Connector) get(ctx context.Context, p policy, path string, params url.Values) ([]byte, http.Header, error) {
	req, e := http.NewRequestWithContext(ctx, "GET", p.Origin+"/api/v4"+path, nil)
	if e != nil {
		return nil, nil, invalid
	}
	req.URL.RawQuery = params.Encode()
	return c.send(p, req)
}
func (c *Connector) send(p policy, req *http.Request) ([]byte, http.Header, error) {
	req.Header.Set("PRIVATE-TOKEN", p.token)
	resp, e := c.client.Do(req)
	if e != nil {
		return nil, nil, offline
	}
	defer resp.Body.Close()
	if resp.StatusCode == 401 || resp.StatusCode == 403 {
		return nil, nil, auth
	}
	if resp.StatusCode/100 != 2 {
		return nil, nil, offline
	}
	b, e := io.ReadAll(io.LimitReader(resp.Body, (1<<20)+1))
	if e != nil || len(b) > 1<<20 {
		return nil, nil, offline
	}
	return b, resp.Header, nil
}
