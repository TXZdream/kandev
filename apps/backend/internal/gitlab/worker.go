package gitlab

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/google/uuid"
	sdk "github.com/kdlbs/kandev/pluginsdk"
	"net/url"
	"strings"
	"time"
)

const AuthMethodWorker = "worker"

type WorkerConnector func(context.Context, string, *sdk.WorkerGitLabRequest) (*sdk.WorkerGitLabResponse, error)
type WorkerBinding struct {
	Profile      string `json:"profile"`
	Device       string `json:"device"`
	Installation string `json:"installation"`
	Revision     string `json:"revision"`
}

func (s *Service) SetWorkerConnector(fn WorkerConnector) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.workerConnector = fn
}
func (s *Service) workerCall(ctx context.Context, profile string, q *sdk.WorkerGitLabRequest) (*sdk.WorkerGitLabResponse, error) {
	s.mu.RLock()
	fn := s.workerConnector
	s.mu.RUnlock()
	if fn == nil || q.Workspace == "" || profile == "" {
		return nil, ErrNotConfigured
	}
	timeout := 15 * time.Second
	if q.Operation == "create_mr" {
		timeout = 30 * time.Second
	}
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	q.RequestId = uuid.NewString()
	out, e := fn(ctx, profile, q)
	if e != nil || out == nil {
		return nil, errors.New("worker_unavailable")
	}
	if out.Error != "" {
		switch out.Error {
		case "worker_denied", "worker_offline", "worker_revoked", "worker_incompatible", "gitlab_auth_failed", "gitlab_policy_denied", "gitlab_write_uncertain":
			return nil, errors.New(out.Error)
		}
		return nil, errors.New("worker_unavailable")
	}
	if !validWorkerResponse(q.Revision, out) {
		return nil, ErrInvalidConfig
	}
	return out, nil
}

func validWorkerResponse(revision string, out *sdk.WorkerGitLabResponse) bool {
	u, err := url.Parse(out.Origin)
	return err == nil && u.Scheme == mentionHTTPSScheme && u.Hostname() != "" &&
		"https://"+u.Host == out.Origin && out.Username != "" && out.Revision != "" &&
		(revision == "" || revision == out.Revision)
}

func (s *Service) probeWorker(ctx context.Context, ws string, req *SetConfigRequest) (*GitLabConfig, *sdk.WorkerGitLabResponse, error) {
	if ws == "" || req.Token != "" || req.WorkerProfileID == "" {
		return nil, nil, ErrInvalidConfig
	}
	q := &sdk.WorkerGitLabRequest{Workspace: ws, Operation: "probe", Revision: req.WorkerRevision}
	out, e := s.workerCall(ctx, req.WorkerProfileID, q)
	if e != nil {
		return nil, nil, e
	}
	if q.Device == "" || q.Installation == "" {
		return nil, nil, ErrInvalidConfig
	}
	b, _ := json.Marshal(WorkerBinding{Profile: req.WorkerProfileID, Device: q.Device, Installation: q.Installation, Revision: out.Revision})
	return &GitLabConfig{WorkspaceID: ws, AuthMethod: AuthMethodWorker, Host: out.Origin, Username: out.Username, WorkerBinding: string(b), WorkerProfileID: req.WorkerProfileID}, out, nil
}
func (s *Service) setWorker(ctx context.Context, ws string, req *SetConfigRequest) (*GitLabConfig, error) {
	if req.WorkerRevision == "" {
		return nil, ErrInvalidConfig
	}
	original, e := s.GetConfigForWorkspace(ctx, ws)
	if e != nil {
		return nil, e
	}
	cfg, _, e := s.probeWorker(ctx, ws, req)
	if e != nil {
		return nil, fmt.Errorf("%w: worker probe failed", ErrInvalidConfig)
	}
	s.configMutationMu.Lock()
	defer s.configMutationMu.Unlock()
	current, e := s.GetConfigForWorkspace(ctx, ws)
	if e != nil || !sameGitLabConfig(original, current) {
		return nil, ErrInvalidConfig
	}
	s.mu.RLock()
	store, secrets := s.store, s.workspaceSecrets
	s.mu.RUnlock()
	if e = s.persistWorkspaceConfigLocked(ctx, store, secrets, ws, cfg, ""); e != nil {
		return nil, e
	}
	return s.GetConfigForWorkspace(ctx, ws)
}
func (cfg *GitLabConfig) Binding() (WorkerBinding, error) {
	var binding WorkerBinding
	if cfg == nil || cfg.AuthMethod != AuthMethodWorker || json.Unmarshal([]byte(cfg.WorkerBinding), &binding) != nil || binding.Profile == "" || binding.Installation == "" || binding.Device == "" || binding.Revision == "" {
		return binding, ErrInvalidConfig
	}
	return binding, nil
}

type workerClient struct {
	*PATClient
	svc     *Service
	config  GitLabConfig
	binding WorkerBinding
}

func (s *Service) newWorkerClient(cfg *GitLabConfig) (Client, error) {
	b, e := cfg.Binding()
	if e != nil {
		return nil, e
	}
	c := &workerClient{PATClient: NewPATClient(cfg.Host, ""), svc: s, config: *cfg, binding: b}
	c.httpClient.Transport = c
	return c, nil
}
func (c *workerClient) current(ctx context.Context) bool {
	cur, e := c.svc.GetConfigForWorkspace(ctx, c.config.WorkspaceID)
	return e == nil && cur != nil && cur.Revision == c.config.Revision && cur.WorkerBinding == c.config.WorkerBinding && cur.AuthMethod == AuthMethodWorker
}
func (c *workerClient) run(ctx context.Context, q *sdk.WorkerGitLabRequest) (*sdk.WorkerGitLabResponse, error) {
	if !c.current(ctx) {
		return nil, ErrNotConfigured
	}
	q.Workspace = c.config.WorkspaceID
	q.Revision = c.binding.Revision
	q.Device = c.binding.Device
	q.Installation = c.binding.Installation
	out, e := c.svc.workerCall(ctx, c.binding.Profile, q)
	if e != nil {
		return nil, e
	}
	if !c.current(ctx) || out.Origin != c.config.Host || out.Username != c.config.Username {
		return nil, ErrWorkspaceHostMismatch
	}
	return out, nil
}
func (c *workerClient) ListUserProjects(ctx context.Context) ([]Project, error) {
	return c.SearchProjects(ctx, "", 50)
}
func (c *workerClient) SearchProjects(ctx context.Context, query string, n int) ([]Project, error) {
	return c.SearchGroupProjects(ctx, "", query, n)
}
func (c *workerClient) SearchGroupProjects(ctx context.Context, group, query string, n int) ([]Project, error) {
	out, e := c.run(ctx, &sdk.WorkerGitLabRequest{Operation: "projects"})
	if e != nil {
		return nil, e
	}
	list := []Project{}
	for _, p := range out.Projects {
		if group != "" && !strings.HasPrefix(p.Path, group+"/") || !strings.Contains(strings.ToLower(p.Path), strings.ToLower(query)) {
			continue
		}
		i := strings.LastIndex(p.Path, "/")
		if i < 1 || p.Id < 1 {
			return nil, ErrInvalidConfig
		}
		list = append(list, Project{ID: p.Id, PathWithNamespace: p.Path, Namespace: p.Path[:i], Path: p.Path[i+1:], Name: p.Path[i+1:], Visibility: "private", WebURL: c.host + "/" + p.Path, DefaultBranch: p.DefaultBranch})
		if n > 0 && len(list) >= n {
			break
		}
	}
	return list, nil
}
func (c *workerClient) ListUserGroups(ctx context.Context) ([]Group, error) {
	projects, e := c.ListUserProjects(ctx)
	if e != nil {
		return nil, e
	}
	seen := map[string]bool{}
	groups := []Group{}
	for _, p := range projects {
		if !seen[p.Namespace] {
			groups = append(groups, Group{ID: p.ID, Path: p.Namespace, Name: p.Namespace})
			seen[p.Namespace] = true
		}
	}
	return groups, nil
}
