package service

import (
	"testing"

	"github.com/kandev/kandev/internal/task/models"
)

func TestWorkerNativeAuthProfile(t *testing.T) {
	provider := models.ExecutorProvider{Identity: WorkerIdentity}
	id := ManagedWorkerID("device")
	config := map[string]string{"worker_id": "device", "auth_mode": "executor"}
	if err := validateWorkerMode(provider, id, config); err != nil {
		t.Fatal(err)
	}
	if validateWorkerMode(provider, "other", config) == nil {
		t.Fatal("accepted unbound profile")
	}
	config["remote_auth_target_home"] = "/home/other"
	if validateWorkerMode(provider, id, config) == nil {
		t.Fatal("accepted host home override")
	}
	config["auth_mode"] = "managed"
	if err := validateWorkerMode(provider, id, config); err != nil {
		t.Fatal(err)
	}
	config["auth_mode"] = "unknown"
	if validateWorkerMode(provider, id, config) == nil {
		t.Fatal("accepted unknown mode")
	}
}
