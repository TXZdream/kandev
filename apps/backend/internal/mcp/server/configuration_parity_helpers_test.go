package mcp

// configurationToolsRegistered reports the modes whose surface carries the
// required Configuration package (REQ-TASKS-COMMAND-CENTER-001).
func configurationToolsRegistered(mode string) bool {
	return mode == ModeConfig || mode == ModeTask || mode == ModeTaskTitlePending
}
