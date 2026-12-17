package wire

type Identity struct {
	Installation, Workspace, Device, Operation, Task, Session, Environment, Execution, Digest string
	Generation                                                                                uint64
}

type GitLabScope struct {
	Origin, Revision string
	Projects         []string
}
type Request struct {
	Native *NativeBinding `json:"native,omitempty"`
	GitLab *GitLabScope   `json:"worker_gitlab,omitempty"`
	Identity
	Action, Handle, Nonce, SHA string
	Port                       uint32
}

type Response struct {
	Handle, Status, Grant, Expiry string
}

const Meta = "X-Worker-Meta"
const Handle = "X-Worker-Handle"
const Port = "X-Worker-Port"
