package wire

type Auth struct {
	Scope, Agent, Action, Attempt string
}
type AuthState struct {
	Code       string `json:"code,omitempty"`
	State      string `json:"state"`
	Attempt    string `json:"attempt,omitempty"`
	Generation string `json:"generation,omitempty"`
	Expires    int64  `json:"expires,omitempty"`
}
type NativeBinding struct {
	Scope, Agent, Generation string
}

func NativeAgent(id string) string {
	switch id {
	case "codex", "codex-acp", "codex-app-server":
		return "codex"
	case "claude", "claude-acp":
		return "claude"
	case "gemini":
		return "gemini"
	case "agy", "antigravity-acp":
		return "agy"
	}
	return ""
}
