package process

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net"
	"net/http"
	"os"
	"strings"
	"time"
)

const workerSocket = "/worker-bridge/socket"

func workerBridgePresent() bool {
	_, err := os.Stat(workerSocket)
	return err == nil
}

func (g *GitOperator) workerMR(ctx context.Context, result *PRCreateResult, info *gitLabRepoInfo, branch, title, body, base string, draft bool) *PRCreateResult {
	result.Error = "Worker GitLab merge request unavailable"
	sha, err := g.runGitCommand(ctx, "rev-parse", "HEAD")
	if err != nil {
		return result
	}
	if draft && !strings.HasPrefix(title, "Draft: ") {
		title = "Draft: " + title
	}
	payload, _ := json.Marshal(map[string]string{"project": info.ProjectPath, "source": branch, "target": cleanBaseBranch(base), "sha": strings.TrimSpace(sha), "title": title, "description": body})
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "http://worker/create-mr", bytes.NewReader(payload))
	if err != nil {
		return result
	}
	transport := &http.Transport{DisableKeepAlives: true, DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
		return (&net.Dialer{}).DialContext(ctx, "unix", workerSocket)
	}}
	client := http.Client{Transport: transport, Timeout: 30 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	resp, err := client.Do(req)
	if err != nil {
		return result
	}
	defer func() { _ = resp.Body.Close() }()
	var mr struct {
		URL string `json:"web_url"`
	}
	if resp.StatusCode != 200 || json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&mr) != nil {
		return result
	}
	link, err := validateGitLabMRWebURL(mr.URL, info)
	if err != nil {
		return result
	}
	result.Success = true
	result.Error = ""
	result.PRURL = link
	result.Output = link
	return result
}
