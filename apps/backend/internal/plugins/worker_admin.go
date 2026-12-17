package plugins

import "context"

// WorkerCredential is only used by the host relay. No cleartext crosses the management API.
func (s *Service) WorkerCredential(ctx context.Context) (string, error) {
	config, err := s.hostForPlugin(workerPluginID).GetConfig(ctx)
	if err != nil {
		return "", err
	}
	if len(config) == 0 {
		return "", nil
	}
	credential, ok := config["credential"].(string)
	if !ok || credential == "" {
		return "", ErrConfigInvalid
	}
	return credential, nil
}

func (s *Service) InitializeWorker(ctx context.Context, installation, credential string) error {
	if installation == "" {
		return ErrConfigInvalid
	}
	return s.updateConfig(ctx, workerPluginID, map[string]any{"credential": credential}, installation)
}
