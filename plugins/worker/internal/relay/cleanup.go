package relay

import (
	"crypto/ed25519"
	"encoding/json"
	"time"

	"github.com/kdlbs/kandev/plugins/worker/internal/wire"
)

func (r *Relay) challenge(id string) (wire.Receipt, error) {
	var c wire.Receipt
	var data string
	err := r.db.QueryRow(`SELECT handle,identity FROM operations JOIN devices ON device=id
 WHERE device=? AND revoked=1 AND done=0`, id).Scan(&c.Handle, &data)
	var a wire.Identity
	if err != nil || json.Unmarshal([]byte(data), &a) != nil {
		return c, denied
	}
	c.Device = id
	c.Generation = a.Generation
	c.Challenge = wire.Random()
	_, err = r.db.Exec("INSERT OR REPLACE INTO challenges VALUES(?,?,?,?)", c.Handle, c.Challenge, c.Generation, time.Now().Unix()+600)
	return c, err
}

func (r *Relay) confirm(c wire.Receipt) error {
	tx, err := r.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var key []byte
	err = tx.QueryRow(`SELECT key FROM devices JOIN operations ON device=id JOIN challenges USING(handle)
 WHERE device=? AND handle=? AND challenge=? AND generation=? AND expiry>? AND revoked=1 AND done=0`,
		c.Device, c.Handle, c.Challenge, c.Generation, time.Now().Unix()).Scan(&key)
	if err != nil || len(key) != ed25519.PublicKeySize || !ed25519.Verify(key, c.Message(), c.Signature) {
		return denied
	}
	if _, err = tx.Exec("UPDATE operations SET done=1 WHERE handle=?", c.Handle); err != nil {
		return err
	}
	return tx.Commit()
}

func (r *Relay) Challenge(id string) (string, error) {
	c, e := r.challenge(id)
	if e != nil {
		return "", e
	}
	b, e := json.Marshal(c)
	return string(b), e
}
func (r *Relay) Confirm(id, receipt string) error {
	var c wire.Receipt
	if json.Unmarshal([]byte(receipt), &c) != nil || c.Device != id {
		return denied
	}
	return r.confirm(c)
}
