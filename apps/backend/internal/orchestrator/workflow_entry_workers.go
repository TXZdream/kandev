package orchestrator

import "context"

type workflowEntryOwnerKey struct{}

func (s *Service) workflowEntryOwner() *callbackOwner {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.workflowEntries == nil {
		s.workflowEntries = newCallbackOwner()
	}
	return s.workflowEntries
}

// Committed entries outlive the request. Nested profile launches stay with
// the same service generation even if a restart races with dispatch.
func (s *Service) launchWorkflowEntry(ctx context.Context, run func(context.Context)) bool {
	owner, ok := ctx.Value(workflowEntryOwnerKey{}).(*callbackOwner)
	if !ok {
		owner = s.workflowEntryOwner()
	}
	return owner.launch(func(lifetime context.Context) {
		entry, cancel := context.WithCancel(context.WithoutCancel(ctx))
		defer cancel()
		stop := context.AfterFunc(lifetime, cancel)
		defer stop()
		if lifetime.Err() != nil {
			cancel()
		}
		run(context.WithValue(entry, workflowEntryOwnerKey{}, owner))
	})
}
