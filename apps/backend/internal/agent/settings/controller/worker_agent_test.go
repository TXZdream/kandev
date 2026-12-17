package controller

import (
	"github.com/kandev/kandev/internal/agent/agents"
	"testing"
)

func TestWorkerAgentProfile(t *testing.T) {
	a := agents.NewAntigravityACP()
	c := newTestController(map[string]agents.Agent{a.ID(): a})
	st := newFakeStore()
	c.repo = st
	seed := func() {
		t.Helper()
		if err := c.EnsureWorkerAgent(t.Context(), a.ID()); err != nil {
			t.Fatal(err)
		}
	}
	seed()
	if len(st.created) != 1 {
		t.Fatal("missing first profile")
	}
	profile := st.created[0]
	profile.Name = "Custom"
	seed()
	if len(st.created) != 1 || profile.Name != "Custom" {
		t.Fatal("overwrote existing profile")
	}
	if e := st.DeleteAgentProfile(t.Context(), profile.ID); e != nil {
		t.Fatal(e)
	}
	seed()
	if len(st.created) != 1 {
		t.Fatal("recreated deleted profile")
	}
}
