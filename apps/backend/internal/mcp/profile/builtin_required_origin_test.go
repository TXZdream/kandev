package profile

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func kanbanManifest(origins map[PackageID]string) *BuiltinManifest {
	packages := make([]PackageID, 0, len(origins))
	for id := range origins {
		packages = append(packages, id)
	}
	return &BuiltinManifest{Version: 1, CatalogVersion: 1, WorkspaceID: "workspace", TaskID: "task", Surface: SurfaceKanbanTask, Packages: packages, Origins: origins}
}

// @covers AC-TASKS-COMMAND-CENTER-001.1
func TestBuiltinManifestRequiredOriginFollowsCatalog(t *testing.T) {
	require.NoError(t, kanbanManifest(map[PackageID]string{PackageCore: "required", PackageConfiguration: "required"}).Validate())
	require.Error(t, kanbanManifest(map[PackageID]string{PackageCore: "required", PackageRichOutput: "required"}).Validate())
	require.Error(t, kanbanManifest(map[PackageID]string{PackageCore: "required", PackageConfiguration: "workspace"}).Validate())
}

func TestBuiltinManifestKeepsPersistedConfigurationOptIn(t *testing.T) {
	require.NoError(t, kanbanManifest(map[PackageID]string{PackageCore: "required", PackageConfiguration: "task"}).Validate())
	require.NoError(t, kanbanManifest(map[PackageID]string{PackageCore: "required"}).Validate())
}
