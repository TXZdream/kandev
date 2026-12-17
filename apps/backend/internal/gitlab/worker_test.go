package gitlab

import (
	"context"
	sdk "github.com/kdlbs/kandev/pluginsdk"
	"testing"
)

func TestWorkerGitLabConnection(t *testing.T) {
	store := newTestStore(t)
	seedWorkspace(t, store, "ws")
	s := newWorkspaceConfigService(t, store, nil)
	s.SetWorkerConnector(func(ctx context.Context, profile string, q *sdk.WorkerGitLabRequest) (*sdk.WorkerGitLabResponse, error) {
		if q.Workspace != "ws" || profile != "office" {
			t.Fatal("scope")
		}
		q.Device = "device"
		q.Installation = "installation"
		out := &sdk.WorkerGitLabResponse{Origin: "https://private.example", Username: "bot", Revision: "v1", Projects: []*sdk.WorkerGitLabProject{{Id: 1, Path: "org/sub/repo", DefaultBranch: "main"}}}
		if q.Operation == "branches" {
			if q.Project != "org/sub/repo" || q.Revision != "v1" {
				t.Fatal("branch scope")
			}
			out.Data = []byte(`[{"name":"feature/worker"}]`)
		}
		return out, nil
	})
	req := &SetConfigRequest{AuthMethod: "worker", WorkerProfileID: "office"}
	check := s.TestConfigForWorkspace(t.Context(), "ws", req)
	if !check.OK || check.WorkerRevision == "" {
		t.Fatal(check)
	}
	req.WorkerRevision = check.WorkerRevision
	cfg, e := s.SetConfigForWorkspace(t.Context(), "ws", req)
	if e != nil || cfg.HasSecret || cfg.WorkerProfileID != "office" {
		t.Fatal(cfg, e)
	}
	if _, _, e = s.ResolveGitLabExecutionCredentials(t.Context(), "ws"); e == nil {
		t.Fatal("credential fallback")
	}
	url := "https://private.example/org/sub/repo.git"
	for _, tc := range []struct {
		profile, path string
		allowed       bool
	}{{"office", url, true}, {"other", url, false}, {"office", url + "/other", false}} {
		origin, _, paths, err := s.WorkerGitLabScope(t.Context(), "ws", tc.profile, []string{tc.path})
		if (err == nil) != tc.allowed || tc.allowed && (origin != cfg.Host || len(paths) != 1 || paths[0] != "org/sub/repo") {
			t.Fatal(tc, err)
		}
	}
	if matched, err := s.VerifyWorkerProject(t.Context(), "ws", "https://private.example/other/project"); !matched || err == nil {
		t.Fatal("unapproved pasted project")
	}
	client, e := s.ClientForWorkspace(t.Context(), "ws")
	if e != nil {
		t.Fatal(e)
	}
	branches, e := client.ListProjectBranches(t.Context(), "org/sub/repo")
	if e != nil || len(branches) != 1 || branches[0].Name != "feature/worker" {
		t.Fatal(branches, e)
	}
	projects, e := client.ListUserProjects(t.Context())
	if e != nil || len(projects) != 1 || projects[0].PathWithNamespace != "org/sub/repo" {
		t.Fatal(projects, e)
	}
	if _, e = s.CopyConfigToWorkspace(t.Context(), "ws", "other"); e == nil {
		t.Fatal("worker copied")
	}
	if e = s.DeleteConfigForWorkspace(t.Context(), "ws"); e != nil {
		t.Fatal(e)
	}
	if _, e = client.ListUserProjects(t.Context()); e == nil {
		t.Fatal("stale client")
	}
}
