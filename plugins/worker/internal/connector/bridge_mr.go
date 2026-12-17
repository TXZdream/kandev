package connector

import (
	"encoding/json"
	"github.com/kdlbs/kandev/plugins/worker/internal/wire"
	"net/http"
	"slices"
)

func (c *Connector) bridgeMR(w http.ResponseWriter, r *http.Request, s wire.GitLabScope) {
	var in struct{ Project, Source, Target, SHA, Title, Description string }
	if r.Method != "POST" || r.URL.RawQuery != "" || json.NewDecoder(http.MaxBytesReader(w, r.Body, 65536)).Decode(&in) != nil || in.SHA == "" || !slices.Contains(s.Projects, in.Project) {
		w.WriteHeader(403)
		return
	}
	p, pr, e := c.scoped(r.Context(), s, in.Project)
	if e != nil || !pr.CreateMR {
		w.WriteHeader(403)
		return
	}
	if in.Target == "" {
		v, err := c.verify(r.Context(), p, pr)
		if err != nil {
			w.WriteHeader(403)
			return
		}
		in.Target = v.DefaultBranch
	}
	out := c.Do(r.Context(), &query{Operation: "create_mr", Revision: s.Revision, Project: in.Project, Source: in.Source, Target: in.Target, Title: in.Title, Description: in.Description, Sha: in.SHA, RequestId: wire.Hash(in.SHA)})
	if out.Error != "" {
		http.Error(w, out.Error, 409)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Write(out.Data)
}
