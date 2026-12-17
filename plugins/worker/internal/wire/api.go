package wire

type Identity struct {
	Installation, Workspace, Device, Operation, Task, Session, Environment, Execution, Digest string
	Generation                                                                                uint64
}

type Request struct {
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
