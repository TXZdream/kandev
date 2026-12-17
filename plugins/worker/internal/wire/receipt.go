package wire

import "encoding/json"

type Receipt struct {
	Device, Handle, Challenge string
	Generation                uint64
	Signature                 []byte
}

func (c Receipt) Message() []byte {
	c.Signature = nil
	b, _ := json.Marshal(c)
	return append([]byte("worker-absence-v1:"), b...)
}
