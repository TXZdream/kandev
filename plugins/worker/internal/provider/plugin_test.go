package provider

import (
	"testing"

	sdk "github.com/kdlbs/kandev/pluginsdk"
)

func TestAuthority(t *testing.T) {
	var _ sdk.ExecutorProviderPlugin = (*Provider)(nil)
	p := new(Provider)
	if _, e := p.ResolveExecutorConnection(t.Context(), &sdk.ResolveExecutorConnectionRequest{Purpose: "other"}); e == nil {
		t.Fatal("invalid purpose")
	}
	if _, e := p.AttachExecutorEnvironment(t.Context(), &sdk.AttachExecutorEnvironmentRequest{Context: &sdk.ExecutorProviderRequestContext{ExecutionId: "new"}, ExpectedRuntimeIdentity: "old"}); e == nil {
		t.Fatal("wrong runtime")
	}
}

func TestProbeBeforeConfiguration(t *testing.T) {
	p := new(Provider)
	out, e := p.ValidateExecutorProfile(t.Context(), &sdk.ValidateExecutorProfileRequest{Profile: &sdk.ExecutorProfileSnapshot{}})
	if e != nil || out == nil || len(out.FieldErrors) == 0 {
		t.Fatal("activation must succeed before configuration")
	}
}
