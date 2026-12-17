package native

import (
	"context"
	"path/filepath"
	"regexp"
	"sync"
	"time"
)

var ansi = regexp.MustCompile("\\x1b\\[[0-9;]*m")
var userCode = regexp.MustCompile(`(?m)^\s*([A-Z0-9]{4,6}-[A-Z0-9]{4,6})\s*$`)

// Keep a bounded transient window. Only the public device verification code is returned.
type devicePrompt struct {
	mu         sync.Mutex
	text, code string
}

func (p *devicePrompt) Write(b []byte) (int, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.code != "" {
		return len(b), nil
	}
	p.text += string(b)
	if len(p.text) > 4096 {
		p.text = p.text[len(p.text)-4096:]
	}
	clean := ansi.ReplaceAllString(p.text, "")
	if matches := userCode.FindStringSubmatch(clean); len(matches) == 2 {
		p.code = matches[1]
		p.text = ""
	}
	return len(b), nil
}
func (p *devicePrompt) Code() string {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.code
}
func (m *Manager) startDevice(home string) error {
	ctx, cancel := context.WithDeadline(context.Background(), time.Unix(m.p.Expires, 0))
	cmd, err := command(ctx, "codex", home, "login", "--device-auth")
	if err != nil {
		cancel()
		return err
	}
	m.cancel = cancel
	m.prompt = &devicePrompt{}
	cmd.Stdout = m.prompt
	cmd.Stderr = m.prompt
	if err = cmd.Start(); err != nil {
		cancel()
		return err
	}
	go func() {
		defer cancel()
		result := "ok"
		if cmd.Wait() != nil {
			result = "failed"
		}
		if ctx.Err() == nil {
			write(filepath.Join(home, "result"), []byte(result))
		}
	}()
	return nil
}
