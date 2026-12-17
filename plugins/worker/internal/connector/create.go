package connector

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/kdlbs/kandev/plugins/worker/internal/wire"
	"net/http"
	"net/url"
	"os"
	"strings"
)

var uncertain = errors.New("gitlab_write_uncertain")

func (c *Connector) create(ctx context.Context, p policy, pr Project, q *query, out *result) error {
	if !pr.CreateMR || q.Source == "" || q.Target == "" || q.Source == q.Target || q.Title == "" || q.RequestId == "" || len(q.Title) > 255 || q.Source == "." || q.Source == ".." {
		return invalid
	}
	select {
	case c.writes <- struct{}{}:
		defer func() { <-c.writes }()
	case <-ctx.Done():
		return offline
	}
	base := fmt.Sprintf("/projects/%d", pr.ID)
	v := url.Values{"state": {"opened"}, "source_branch": {q.Source}, "target_branch": {q.Target}, "per_page": {"2"}}
	b, _, e := c.get(ctx, p, base+"/merge_requests", v)
	if e != nil {
		return e
	}
	var found []json.RawMessage
	if json.Unmarshal(b, &found) != nil || len(found) > 1 {
		return uncertain
	}
	if len(found) == 1 {
		var mr struct {
			Source int64 `json:"source_project_id"`
			Target int64 `json:"target_project_id"`
			SHA    string
		}
		if json.Unmarshal(found[0], &mr) != nil || mr.Source != pr.ID || mr.Target != pr.ID || q.Sha != "" && mr.SHA != q.Sha {
			return uncertain
		}
		out.Data, e = projectJSON(found[0], p.Origin)
		return e
	}
	branch, _, e := c.get(ctx, p, base+"/repository/branches/"+url.PathEscape(q.Source), nil)
	if e != nil {
		return e
	}
	var ref struct{ Commit struct{ ID string } }
	if json.Unmarshal(branch, &ref) != nil || ref.Commit.ID == "" || q.Sha != "" && q.Sha != ref.Commit.ID {
		return invalid
	}
	name := "mr-" + wire.Hash(p.revision+"\x00"+q.Project+"\x00"+q.Source+"\x00"+q.Target+"\x00"+ref.Commit.ID)
	f, e := os.OpenFile(c.dir+"/"+name, os.O_CREATE|os.O_WRONLY|os.O_EXCL, 0600)
	if e != nil {
		return uncertain
	}
	payload, _ := json.Marshal(map[string]string{"source_branch": q.Source, "target_branch": q.Target, "title": q.Title, "description": q.Description})
	_, e = f.WriteString(wire.Sum(payload))
	if e == nil {
		e = f.Sync()
	}
	f.Close()
	if e != nil {
		return uncertain
	}
	req, e := http.NewRequestWithContext(ctx, "POST", p.Origin+"/api/v4"+base+"/merge_requests", strings.NewReader(string(payload)))
	if e != nil {
		return invalid
	}
	req.Header.Set("Content-Type", "application/json")
	data, _, e := c.send(p, req)
	if e != nil {
		return uncertain
	}
	out.Data, e = projectJSON(data, p.Origin)
	return e
}
