package pluginsdk

import (
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
	"testing"
)

func TestWorkerGitLabOptional(t *testing.T) {
	s := &grpcPluginServer{impl: &UnimplementedPlugin{}}
	_, err := s.WorkerGitLab(t.Context(), &WorkerGitLabRequest{})
	if status.Code(err) != codes.Unimplemented {
		t.Fatal(err)
	}
}
