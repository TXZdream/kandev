package main

import (
	"github.com/kdlbs/kandev/plugins/worker/internal/provider"
	"github.com/kdlbs/kandev/pluginsdk"
)

func main() { pluginsdk.Serve(&provider.Provider{}) }
