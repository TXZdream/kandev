package worker

import (
	"crypto/ed25519"
	"encoding/json"
	"io"
	"path/filepath"

	"github.com/kdlbs/kandev/plugins/worker/internal/supervisor"
	"github.com/kdlbs/kandev/plugins/worker/internal/wire"
)

func ConfirmStop(dir string, in io.Reader, out io.Writer) error {
	d, e := Load(dir)
	if e != nil {
		return e
	}
	var c wire.Receipt
	if json.NewDecoder(io.LimitReader(in, 4096)).Decode(&c) != nil || c.Device != d.ID || !handle.MatchString(c.Handle) || !handle.MatchString(c.Challenge) {
		return supervisor.Err
	}
	if e = supervisor.Stop(filepath.Join(dir, c.Handle)); e != nil {
		return e
	}
	c.Signature = ed25519.Sign(d.Private, c.Message())
	return json.NewEncoder(out).Encode(c)
}
