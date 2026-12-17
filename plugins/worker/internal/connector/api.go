package connector

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"strconv"
	"strings"
	"time"

	sdk "github.com/kdlbs/kandev/pluginsdk"
)

type query = sdk.WorkerGitLabRequest
type result = sdk.WorkerGitLabResponse

func (c *Connector) Do(ctx context.Context, q *query) *result {
	timeout := 15 * time.Second
	if q.Operation == "create_mr" {
		timeout = 30 * time.Second
	}
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	if q.Operation != "probe" && q.Revision == "" {
		return &result{Error: invalid.Error()}
	}
	p, e := c.authorized(ctx, q.Revision)
	if e != nil {
		return failure(e)
	}
	out := &result{Origin: p.Origin, Username: p.username, Revision: p.revision}
	if e = c.dispatch(ctx, q, p, out); e != nil {
		return failure(e)
	}
	b, e := json.Marshal(out)
	if e != nil || len(b) > 1<<20 || bytes.Contains(b, []byte(p.token)) || bytes.Contains(out.Data, []byte(p.token)) {
		return failure(invalid)
	}
	return out
}
func failure(e error) *result {
	if errors.Is(e, auth) || errors.Is(e, invalid) || errors.Is(e, uncertain) {
		return &result{Error: e.Error()}
	}
	return &result{Error: offline.Error()}
}

func (c *Connector) dispatch(ctx context.Context, q *query, p policy, out *result) error {
	if q.Operation == "probe" || q.Operation == "projects" {
		for _, pr := range p.Projects {
			v, e := c.verify(ctx, p, pr)
			if e != nil {
				return e
			}
			out.Projects = append(out.Projects, &sdk.WorkerGitLabProject{Path: v.Path, Id: v.ID, DefaultBranch: v.DefaultBranch, Push: v.Push, CreateMr: v.CreateMR})
		}
		return nil
	}
	if q.Project == "" && (q.Operation == "issues" || q.Operation == "mrs") {
		return c.search(ctx, p, q, out)
	}
	for _, pr := range p.Projects {
		if pr.Path != q.Project && strconv.FormatInt(pr.ID, 10) != q.Project {
			continue
		}
		v, e := c.verify(ctx, p, pr)
		if e != nil {
			return e
		}
		if q.Operation == "create_mr" {
			return c.create(ctx, p, v, q, out)
		}
		return c.read(ctx, p, v, q, out)
	}
	return invalid
}
func params(q *query) (url.Values, error) {
	values := url.Values{}
	for key, v := range q.Filters {
		if len(v) > 512 {
			return nil, invalid
		}
		switch key {
		case "page", "per_page":
			n, e := strconv.Atoi(v)
			if e != nil || n < 1 || n > 10000 || key == "per_page" && n > 100 {
				return nil, invalid
			}
		case "state", "scope", "labels", "milestone", "search", "author_id", "author_username", "assignee_id", "assignee_username", "reviewer_id", "reviewer_username", "source_branch", "target_branch", "updated_after", "created_after", "order_by", "sort", "ref", "status", "draft", "wip", "confidential", "non_archived", "with_labels_details", "type":
		default:
			return nil, invalid
		}
		values.Set(key, v)
	}
	return values, nil
}
func (c *Connector) read(ctx context.Context, p policy, pr Project, q *query, out *result) error {
	path := fmt.Sprintf("/projects/%d", pr.ID)
	suffix := map[string]string{"project": "", "branches": "/repository/branches", "mrs": "/merge_requests", "issues": "/issues", "pipelines": "/pipelines"}
	if q.Iid > 0 {
		switch q.Operation {
		case "jobs":
			suffix["jobs"] = fmt.Sprintf("/pipelines/%d/jobs", q.Iid)
		case "approvals", "discussions":
			suffix[q.Operation] = fmt.Sprintf("/merge_requests/%d/%s", q.Iid, q.Operation)
		}
	}
	part, ok := suffix[q.Operation]
	if !ok {
		return invalid
	}
	if q.Iid != 0 && q.Operation != "jobs" && q.Operation != "approvals" && q.Operation != "discussions" {
		if q.Iid < 1 || (q.Operation != "mrs" && q.Operation != "issues" && q.Operation != "pipelines") {
			return invalid
		}
		part += fmt.Sprintf("/%d", q.Iid)
	}
	v, e := params(q)
	if e != nil {
		return e
	}
	b, h, e := c.get(ctx, p, path+part, v)
	if e != nil {
		return e
	}
	out.Data, e = projectJSON(b, p.Origin)
	out.Total = h.Get("X-Total")
	out.NextPage = h.Get("X-Next-Page")
	return e
}

// Search project endpoints separately so the account's other groups cannot appear.
func (c *Connector) search(ctx context.Context, p policy, q *query, out *result) error {
	var rows []json.RawMessage
	v, e := params(q)
	if e != nil {
		return e
	}
	page, _ := strconv.Atoi(v.Get("page"))
	size, _ := strconv.Atoi(v.Get("per_page"))
	page = max(1, page)
	if size == 0 {
		size = 20
	}
	skip := (page - 1) * size
	total := 0
	for _, pr := range p.Projects {
		if _, e := c.verify(ctx, p, pr); e != nil {
			return e
		}
		queryCopy := &query{Operation: q.Operation, Filters: map[string]string{}}
		for k, val := range q.Filters {
			queryCopy.Filters[k] = val
		}
		queryCopy.Filters["per_page"] = strconv.Itoa(size)
		for n := 1; n <= 100; n++ {
			queryCopy.Filters["page"] = strconv.Itoa(n)
			part := new(result)
			if e = c.read(ctx, p, pr, queryCopy, part); e != nil {
				return e
			}
			var chunk []json.RawMessage
			if json.Unmarshal(part.Data, &chunk) != nil {
				return offline
			}
			total += len(chunk)
			for _, row := range chunk {
				if skip > 0 {
					skip--
					continue
				}
				if len(rows) < size {
					rows = append(rows, row)
				}
			}
			if part.NextPage == "" {
				break
			}
			if n == 100 {
				return offline
			}
		}
	}
	if rows == nil {
		rows = []json.RawMessage{}
	}
	out.Data, e = json.Marshal(rows)
	out.Total = strconv.Itoa(total)
	return e
}

func projectJSON(data []byte, origin string) ([]byte, error) {
	var v any
	d := json.NewDecoder(bytes.NewReader(data))
	d.UseNumber()
	if e := d.Decode(&v); e != nil {
		return nil, e
	}
	return json.Marshal(filter(v, origin))
}
func filter(v any, origin string) any {
	switch x := v.(type) {
	case []any:
		for i, item := range x {
			x[i] = filter(item, origin)
		}
		return x
	case map[string]any:
		o := map[string]any{}
		for k, val := range x {
			switch k {
			case "approvals_required", "resolvable", "resolved", "body", "stage", "id", "iid", "title", "name", "username", "description", "sha", "state", "status", "path", "path_with_namespace", "default_branch", "project_id", "source_project_id", "target_project_id", "source_branch", "target_branch", "created_at", "updated_at", "merged_at", "closed_at", "draft", "work_in_progress", "ref", "merge_status", "detailed_merge_status", "has_conflicts", "blocking_discussions_resolved", "start_sha", "head_sha", "base_sha", "full", "changes_count", "due_date", "user_notes_count", "pipeline_id":
				switch val.(type) {
				case string, json.Number, bool, nil:
					o[k] = val
				}
			case "web_url":
				if s, ok := val.(string); ok && strings.HasPrefix(s, origin+"/") {
					o[k] = s
				}
			case "approved_by", "user", "notes", "references", "author", "assignees", "reviewers", "labels", "milestone", "pipeline", "head_pipeline", "diff_refs", "commit":
				o[k] = filter(val, origin)
			}
		}
		return o
	default:
		return v
	}
}
