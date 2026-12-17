package connector

import (
	"context"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/kdlbs/kandev/plugins/worker/internal/wire"
)

func (c *Connector) scoped(ctx context.Context, s wire.GitLabScope, path string) (policy, Project, error) {
	if s.Revision == "" {
		return policy{}, Project{}, invalid
	}
	p, e := c.authorized(ctx, s.Revision)
	if e == nil && p.Origin == s.Origin {
		for _, pr := range p.Projects {
			if pr.Path == path {
				_, e = c.verify(ctx, p, pr)
				return p, pr, e
			}
		}
	}
	return policy{}, Project{}, invalid
}

// StartBridge runs in the supervisor's private allocation directory.
func (c *Connector) StartBridge(s wire.GitLabScope, connected func() bool) (func(), error) {
	if len(s.Projects) == 0 || len(s.Projects) > 50 {
		return nil, invalid
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	var config strings.Builder
	for i, path := range s.Projects {
		if _, _, e := c.scoped(ctx, s, path); e != nil {
			return nil, e
		}
		fmt.Fprintf(&config, "[url \"kandev::%d\"]\n insteadOf = %s/%s.git\n insteadOf = %s/%s\n", i, s.Origin, path, s.Origin, path)
	}
	if os.Mkdir("bridge", 0700) != nil || os.WriteFile("bridge/config", []byte(config.String()), 0600) != nil {
		return nil, invalid
	}
	l, e := net.Listen("unix", "bridge/socket")
	if e != nil {
		return nil, e
	}
	bridge := c.bridge(s)
	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !connected() {
			w.WriteHeader(403)
			return
		}
		bridge.ServeHTTP(w, r)
	})
	srv := &http.Server{Handler: handler, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 10 * time.Minute, WriteTimeout: 10 * time.Minute, MaxHeaderBytes: 16384}
	go srv.Serve(l)
	return func() { srv.Close() }, nil
}

func (c *Connector) bridge(s wire.GitLabScope) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/create-mr" {
			c.bridgeMR(w, r, s)
			return
		}
		slot, path, ok := strings.Cut(strings.TrimPrefix(r.URL.Path, "/"), "/")
		i, e := strconv.Atoi(slot)
		if !ok || e != nil || i < 0 || i >= len(s.Projects) || slot != strconv.Itoa(i) || r.URL.RawPath != "" {
			w.WriteHeader(403)
			return
		}
		service := path
		kind := "result"
		if r.Method == "GET" && path == "info/refs" {
			service = strings.TrimPrefix(r.URL.RawQuery, "service=")
			kind = "advertisement"
			if r.URL.RawQuery != "service="+service {
				w.WriteHeader(403)
				return
			}
		} else if r.Method != "POST" || r.URL.RawQuery != "" || r.Header.Get("Content-Type") != "application/x-"+service+"-request" {
			w.WriteHeader(403)
			return
		}
		if service != "git-upload-pack" && service != "git-receive-pack" {
			w.WriteHeader(403)
			return
		}
		p, pr, e := c.scoped(r.Context(), s, s.Projects[i])
		if e != nil || service == "git-receive-pack" && !pr.Push {
			w.WriteHeader(403)
			return
		}
		req, e := http.NewRequestWithContext(r.Context(), r.Method, p.Origin+"/"+pr.Path+".git/"+path, r.Body)
		if e != nil {
			w.WriteHeader(403)
			return
		}
		req.ContentLength = r.ContentLength
		req.URL.RawQuery = r.URL.RawQuery
		req.SetBasicAuth("oauth2", p.token)
		if r.Method == "POST" {
			req.Header.Set("Content-Type", "application/x-"+service+"-request")
			if r.Header.Get("Content-Encoding") == "gzip" {
				req.Header.Set("Content-Encoding", "gzip")
			}
		}
		if r.Header.Get("Git-Protocol") == "version=2" {
			req.Header.Set("Git-Protocol", "version=2")
		}
		client := *c.client
		client.Timeout = 10 * time.Minute
		resp, e := client.Do(req)
		if e != nil {
			w.WriteHeader(502)
			return
		}
		defer resp.Body.Close()
		mime := "application/x-" + service + "-" + kind
		if resp.StatusCode != 200 || resp.Header.Get("Content-Type") != mime {
			w.WriteHeader(502)
			return
		}
		w.Header().Set("Content-Type", mime)
		io.Copy(w, resp.Body)
	})
}
