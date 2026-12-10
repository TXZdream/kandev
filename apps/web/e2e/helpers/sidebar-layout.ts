import type { SidebarLayoutApi } from "../../lib/types/http-user-settings";
import type { ApiClient } from "./api-client";

export async function restoreSidebarLayout(
  apiClient: ApiClient,
  workspaceId: string,
  layout: SidebarLayoutApi | undefined,
): Promise<void> {
  const currentLayout = (await apiClient.getUserSettings()).settings.sidebar_layouts_by_workspace?.[
    workspaceId
  ];
  await apiClient.saveUserSettings({
    sidebar_layout_state: {
      workspace_id: workspaceId,
      expected_revision: currentLayout?.revision ?? 0,
      layout: layout ?? null,
    },
  });
}

const CLASSIC_SIDEBAR_NODES = [
  ["new-task", "new_task"],
  ["home", "home"],
  ["inbox", "inbox"],
  ["needs-you-inbox", "needs_you_inbox"],
  ["coordinators", "coordinators"],
  ["automations", "automations"],
  ["canvases", "canvases"],
  ["integrations", "integrations"],
] as const;

/**
 * Saves the full builtin layout as a custom layout. The default kanban rail
 * omits Automations and Canvases; a saved layout still renders them.
 */
export async function saveClassicSidebarLayout(
  apiClient: ApiClient,
  workspaceId: string,
): Promise<void> {
  await restoreSidebarLayout(apiClient, workspaceId, {
    version: 1,
    revision: 0,
    nodes: CLASSIC_SIDEBAR_NODES.map(([id, destinationId]) => ({
      id,
      kind: "builtin",
      visible: true,
      destination_id: destinationId,
    })),
  });
}
