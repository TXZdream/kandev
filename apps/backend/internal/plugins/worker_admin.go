package plugins

import (
	"context"
	"github.com/kdlbs/kandev/plugins/worker/managed"
)

type nativeWorkerResolver func(context.Context, managed.NativeLaunch) error

func (s *Service) SetNativeWorker(fn nativeWorkerResolver) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.nativeWorker = fn
}
func (s *Service) PrepareNativeWorker(ctx context.Context, l managed.NativeLaunch) error {
	s.mu.Lock()
	fn := s.nativeWorker
	s.mu.Unlock()
	if fn == nil {
		return ErrExecutorProviderUnavailable
	}
	return fn(ctx, l)
}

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
