package provider

import (
	"bytes"
	"context"
	"encoding/json"
	sdk "github.com/kdlbs/kandev/pluginsdk"
	"io"
	"net/http"
	"time"
)

func (p *Provider) WorkerGitLab(ctx context.Context, q *sdk.WorkerGitLabRequest) (*sdk.WorkerGitLabResponse, error) {
	origin, token, e := p.config(ctx)
	if e != nil {
		return nil, e
	}
	b, e := json.Marshal(q)
	if e != nil || len(b) > 65536 {
		return nil, unavailable
	}
	req, e := http.NewRequestWithContext(ctx, "POST", origin+"/v1/gitlab", bytes.NewReader(b))
	if e != nil {
		return nil, unavailable
	}
	req.Header.Set("Authorization", "Bearer "+token)
	client := http.Client{Timeout: 30 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	resp, e := client.Do(req)
	if e != nil {
		return nil, unavailable
	}
	defer resp.Body.Close()
	out := new(sdk.WorkerGitLabResponse)
	if resp.StatusCode != 200 || json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(out) != nil {
		return nil, unavailable
	}
	return out, nil
}
