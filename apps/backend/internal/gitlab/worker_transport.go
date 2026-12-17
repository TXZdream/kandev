package gitlab

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	sdk "github.com/kdlbs/kandev/pluginsdk"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
)

// RoundTrip adapts native GitLab response handling to a closed operation set.
// No request URL, token, headers or opaque request body cross the worker boundary.
func (c *workerClient) RoundTrip(req *http.Request) (*http.Response, error) {
	q, e := workerQuery(req)
	if e != nil {
		return nil, e
	}
	out, e := c.run(req.Context(), q)
	if e != nil {
		return nil, e
	}
	data := out.Data
	if q.Operation == "probe" {
		data, _ = json.Marshal(map[string]string{"username": out.Username})
	}
	headers := http.Header{}
	if out.Total != "" {
		headers.Set("X-Total", out.Total)
	}
	if out.NextPage != "" {
		page, e := strconv.Atoi(out.NextPage)
		cur, _ := strconv.Atoi(q.Filters["page"])
		if e != nil || page != max(1, cur)+1 || page > 10000 {
			return nil, ErrInvalidConfig
		}
		next := *req.URL
		v := next.Query()
		v.Set("page", out.NextPage)
		next.RawQuery = v.Encode()
		headers.Set("Link", fmt.Sprintf(`<%s>; rel="next"`, next.String()))
	}
	return &http.Response{StatusCode: 200, Status: "200 OK", Header: headers, Body: io.NopCloser(bytes.NewReader(data)), Request: req}, nil
}
func workerQuery(r *http.Request) (*sdk.WorkerGitLabRequest, error) {
	if !strings.HasPrefix(r.URL.EscapedPath(), "/api/v4/") {
		return nil, ErrInvalidConfig
	}
	parts := strings.Split(strings.TrimPrefix(r.URL.EscapedPath(), "/api/v4/"), "/")
	q := &sdk.WorkerGitLabRequest{Filters: map[string]string{}}
	for k, values := range r.URL.Query() {
		if len(values) != 1 {
			return nil, ErrInvalidConfig
		}
		q.Filters[k] = values[0]
	}
	if len(parts) >= 2 && parts[0] == "projects" {
		project, e := url.PathUnescape(parts[1])
		if e != nil || project == "" {
			return nil, ErrInvalidConfig
		}
		q.Project = project
		parts = parts[2:]
	}
	if r.Method != http.MethodGet {
		return nil, ErrInvalidConfig
	}
	if q.Project == "" {
		q.Operation = map[string]string{"user": "probe", "merge_requests": workerMRs, workerIssues: workerIssues}[strings.Join(parts, "/")]
		if q.Operation == "" {
			return nil, ErrInvalidConfig
		}
		return q, nil
	}
	return workerProjectQuery(q, parts)
}

const (
	workerMRs       = "mrs"
	workerIssues    = "issues"
	workerPipelines = "pipelines"
)

func workerProjectQuery(q *sdk.WorkerGitLabRequest, parts []string) (*sdk.WorkerGitLabRequest, error) {
	switch strings.Join(parts, "/") {
	case "":
		q.Operation = "project"
		return q, nil
	case "repository/branches":
		q.Operation = "branches"
		return q, nil
	}
	switch parts[0] {
	case "merge_requests":
		q.Operation = workerMRs
	case workerIssues, workerPipelines:
		q.Operation = parts[0]
	default:
		return nil, ErrInvalidConfig
	}
	if len(parts) == 1 {
		return q, nil
	}
	id, err := strconv.ParseInt(parts[1], 10, 64)
	if err != nil || id < 1 {
		return nil, ErrInvalidConfig
	}
	q.Iid = id
	if len(parts) == 2 {
		return q, nil
	}
	if len(parts) != 3 || !validWorkerSubresource(q.Operation, parts[2]) {
		return nil, ErrInvalidConfig
	}
	q.Operation = parts[2]
	return q, nil
}

func validWorkerSubresource(operation, resource string) bool {
	switch operation {
	case workerMRs:
		return resource == "approvals" || resource == "discussions"
	case workerPipelines:
		return resource == "jobs"
	}
	return false
}

func (c *workerClient) CreateMR(ctx context.Context, project, source, target, title, description string, draft bool) (*MR, error) {
	if draft && !strings.HasPrefix(strings.ToLower(title), "draft:") {
		title = "Draft: " + title
	}
	out, e := c.run(ctx, &sdk.WorkerGitLabRequest{Operation: "create_mr", Project: project, Source: source, Target: target, Title: title, Description: description})
	if e != nil {
		return nil, e
	}
	var raw rawMR
	if json.Unmarshal(out.Data, &raw) != nil || raw.IID < 1 || raw.SourceBranch != source || raw.TargetBranch != target || !strings.HasPrefix(raw.WebURL, c.host+"/"+project+"/-/merge_requests/") {
		return nil, ErrInvalidConfig
	}
	return convertRawMR(&raw), nil
}
