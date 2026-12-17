package provider

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/kdlbs/kandev/plugins/worker/internal/wire"
	sdk "github.com/kdlbs/kandev/pluginsdk"
)

type Provider struct{ sdk.UnimplementedPlugin }

var unavailable = errors.New("worker unavailable or unauthorized")

func capabilities() *sdk.ExecutorProviderCapabilities {
	return &sdk.ExecutorProviderCapabilities{Terminal: true, Git: true, Files: true, Reattach: true, Retention: "unknown"}
}

func (p *Provider) config(ctx context.Context) (string, string, error) {
	if p.Host() == nil {
		return "", "", unavailable
	}
	cfg, e := p.Host().GetConfig(ctx)
	cred, _ := cfg["credential"].(string)
	origin, token, _ := strings.Cut(strings.TrimSpace(cred), "#")
	if e != nil || !wire.ValidServer(origin) || len(token) != 64 {
		return "", "", unavailable
	}
	return origin, token, nil
}

func (p *Provider) ValidateExecutorProfile(ctx context.Context, q *sdk.ValidateExecutorProfileRequest) (*sdk.ValidateExecutorProfileResponse, error) {
	out := &sdk.ValidateExecutorProfileResponse{Capabilities: capabilities()}
	if b, e := hex.DecodeString(q.GetProfile().GetConfig()["worker_id"]); e != nil || len(b) != 32 {
		out.FieldErrors = []*sdk.ExecutorProviderFieldError{{Field: "worker_id", Code: "invalid", MessageId: "invalid_worker"}}
		return out, nil
	}
	origin, _, e := p.config(ctx)
	if strings.HasSuffix(origin, wire.ManagedPrefix) && q.GetProfile().GetProfileId() != wire.ProfileID(q.GetProfile().GetConfig()["worker_id"]) {
		return nil, unavailable
	}
	return out, e
}

type state struct {
	Device    string `json:"worker_id"`
	Workspace string `json:"workspace_id"`
}

func descriptor(a wire.Request) *sdk.ExecutorResourceDescriptor {
	b, _ := json.Marshal(state{a.Device, a.Workspace})
	return &sdk.ExecutorResourceDescriptor{ResourceHandle: a.Handle, StateJson: string(b), Platform: "linux-amd64", Capabilities: capabilities(), Retention: "unknown", StateVersion: 1}
}

func (p *Provider) request(ctx context.Context, c *sdk.ExecutorProviderRequestContext, profile *sdk.ExecutorProfileSnapshot, res *sdk.ExecutorResourceDescriptor, action string) (wire.Request, error) {
	var a wire.Request
	if p.Host() == nil || c == nil || c.TaskId == "" || c.InstallationId == "" || c.ProviderKey != "worker" || c.ContractVersion != 1 || c.OperationId == "" || c.ExecutionId == "" {
		return a, unavailable
	}
	var st state
	if res != nil {
		if res.StateVersion != 1 || json.Unmarshal([]byte(res.StateJson), &st) != nil || res.ResourceHandle == "" {
			return a, unavailable
		}
		a.Handle = res.ResourceHandle
	} else {
		task, e := p.Host().Tasks().Get(ctx, c.TaskId)
		if e != nil || task == nil || task.ID != c.TaskId {
			return a, unavailable
		}
		st = state{profile.GetConfig()["worker_id"], task.WorkspaceID}
	}
	if st.Workspace == "" || st.Device == "" || (c.WorkspaceId != "" && c.WorkspaceId != st.Workspace) {
		return a, unavailable
	}
	a.Action = action
	a.Identity = wire.Identity{Device: st.Device, Workspace: st.Workspace, Installation: c.InstallationId, Task: c.TaskId, Session: c.SessionId, Environment: c.EnvironmentId, Execution: c.ExecutionId, Generation: c.EnvironmentGeneration, Operation: c.OperationId, Digest: c.InputDigest}
	return a, nil
}

func (p *Provider) call(ctx context.Context, a wire.Request, data []byte) (wire.Response, string, error) {
	var out wire.Response
	origin, token, e := p.config(ctx)
	if e != nil {
		return out, "", e
	}
	req, e := http.NewRequestWithContext(ctx, "POST", origin+"/v1/provider", bytes.NewReader(data))
	if e != nil {
		return out, "", unavailable
	}
	b, _ := json.Marshal(a)
	req.Header.Set(wire.Meta, base64.RawURLEncoding.EncodeToString(b))
	req.Header.Set("Authorization", "Bearer "+token)
	client := http.Client{Timeout: 9 * time.Minute, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	resp, e := client.Do(req)
	if e != nil {
		return out, "", unavailable
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 || json.NewDecoder(io.LimitReader(resp.Body, 4096)).Decode(&out) != nil {
		return out, "", unavailable
	}
	return out, origin, nil
}

func (p *Provider) ProvisionExecutorEnvironment(ctx context.Context, q *sdk.ProvisionExecutorEnvironmentRequest) (*sdk.ProvisionExecutorEnvironmentResponse, error) {
	a, e := p.request(ctx, q.Context, q.Profile, nil, "reserve")
	if e != nil {
		return nil, e
	}
	var b struct {
		GitLab    *wire.GitLabScope `json:"worker_gitlab"`
		Nonce     string
		Port      uint32 `json:"runtime_port"`
		Execution string `json:"execution_id"`
		Artifact  string `json:"artifact_id"`
	}
	host, ok := p.Host().(sdk.ExecutorProviderHost)
	if !ok || json.Unmarshal([]byte(q.BootstrapJson), &b) != nil || b.Nonce == "" || b.Port == 0 || b.Port > 65535 || b.Execution != a.Execution || b.Artifact != "agentctl" {
		return nil, unavailable
	}
	result, _, e := p.call(ctx, a, nil)
	if e != nil {
		return nil, e
	}
	a.Handle = result.Handle
	res := descriptor(a)
	api := host.ExecutorProvider()
	cp, e := api.CheckpointExecutorResource(ctx, &sdk.CheckpointExecutorResourceRequest{Context: q.Context, Resource: res, Phase: "artifact_staging"})
	if e != nil || !cp.GetAccepted() {
		return nil, unavailable
	}
	var data []byte
	var final bool
	e = api.ReadExecutorRuntimeArtifact(ctx, &sdk.ReadExecutorRuntimeArtifactRequest{Context: q.Context, ArtifactId: b.Artifact, Platform: res.Platform}, func(part *sdk.ExecutorRuntimeArtifactChunk) error {
		if final || part.TotalSizeBytes > wire.Limit || len(data)+len(part.Data) > wire.Limit {
			return unavailable
		}
		if data == nil {
			data = make([]byte, 0, int(part.TotalSizeBytes))
		}
		data = append(data, part.Data...)
		final = part.Final
		if final {
			a.SHA = part.Sha256
			if uint64(len(data)) != part.TotalSizeBytes || wire.Sum(data) != a.SHA {
				return unavailable
			}
		}
		return nil
	})
	if e != nil || !final {
		return nil, unavailable
	}
	a.Action = "start"
	a.GitLab = b.GitLab
	a.Nonce = b.Nonce
	a.Port = b.Port
	ans, _, e := p.call(ctx, a, data)
	if e != nil || ans.Status != "running" {
		return nil, unavailable
	}
	return &sdk.ProvisionExecutorEnvironmentResponse{Resource: res}, nil
}

func (p *Provider) RecoverExecutorOperation(ctx context.Context, q *sdk.RecoverExecutorOperationRequest) (*sdk.RecoverExecutorOperationResponse, error) {
	a, e := p.request(ctx, q.Context, q.Profile, nil, "recover")
	if e != nil {
		return nil, e
	}
	ans, _, e := p.call(ctx, a, nil)
	if e != nil {
		return &sdk.RecoverExecutorOperationResponse{Outcome: "unknown"}, nil
	}
	out := &sdk.RecoverExecutorOperationResponse{Outcome: ans.Status}
	if ans.Status == "found" {
		a.Handle = ans.Handle
		out.Resource = descriptor(a)
	}
	return out, nil
}

func (p *Provider) InspectExecutorEnvironment(ctx context.Context, q *sdk.InspectExecutorEnvironmentRequest) (*sdk.InspectExecutorEnvironmentResponse, error) {
	a, e := p.request(ctx, q.Context, nil, q.Resource, "inspect")
	if e != nil {
		return nil, e
	}
	ans, _, e := p.call(ctx, a, nil)
	if e != nil {
		ans.Status = "unknown"
	}
	return &sdk.InspectExecutorEnvironmentResponse{State: ans.Status}, nil
}

func (p *Provider) AttachExecutorEnvironment(ctx context.Context, q *sdk.AttachExecutorEnvironmentRequest) (*sdk.AttachExecutorEnvironmentResponse, error) {
	if q.ExpectedRuntimeIdentity == "" || q.ExpectedRuntimeIdentity != q.GetContext().GetExecutionId() {
		return nil, unavailable
	}
	s, e := p.InspectExecutorEnvironment(ctx, &sdk.InspectExecutorEnvironmentRequest{Context: q.Context, Resource: q.Resource})
	if e != nil || s.State != "running" {
		return nil, unavailable
	}
	return &sdk.AttachExecutorEnvironmentResponse{Resource: q.Resource}, nil
}

func (p *Provider) ResolveExecutorConnection(ctx context.Context, q *sdk.ResolveExecutorConnectionRequest) (*sdk.ResolveExecutorConnectionResponse, error) {
	if q.Purpose != "agentctl" || q.RuntimePort == 0 || q.RuntimePort > 65535 {
		return nil, unavailable
	}
	a, e := p.request(ctx, q.Context, nil, q.Resource, "lease")
	if e != nil {
		return nil, e
	}
	a.Port = q.RuntimePort
	ans, origin, e := p.call(ctx, a, nil)
	if e != nil || ans.Grant == "" {
		return nil, unavailable
	}
	if strings.HasSuffix(origin, wire.ManagedPrefix) {
		origin += "/runtime"
	}
	headers := map[string]string{wire.Lease: ans.Grant}
	return &sdk.ResolveExecutorConnectionResponse{Lease: &sdk.ExecutorConnectionLease{BaseUrl: origin, HttpHeaders: headers, WebsocketHeaders: headers, ExpiresAt: ans.Expiry, Generation: wire.Random()}}, nil
}

func (p *Provider) DestroyExecutorEnvironment(ctx context.Context, q *sdk.DestroyExecutorEnvironmentRequest) (*sdk.DestroyExecutorEnvironmentResponse, error) {
	if q.CleanupClaim == "" {
		return nil, unavailable
	}
	a, e := p.request(ctx, q.Context, nil, q.Resource, "destroy")
	if e != nil {
		return nil, e
	}
	ans, _, e := p.call(ctx, a, nil)
	if e != nil {
		return nil, e
	}
	return &sdk.DestroyExecutorEnvironmentResponse{ConfirmedAbsent: ans.Status == "absent"}, nil
}
