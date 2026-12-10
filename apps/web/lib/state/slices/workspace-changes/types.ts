import type { WorkspaceChange } from "@/lib/types/workspace-change";

export type WorkspaceChangesSliceState = {
  workspaceChanges: {
    /** Changes an assistant conversation made, oldest first. */
    bySession: Record<string, WorkspaceChange[] | undefined>;
  };
};

export type WorkspaceChangesSliceActions = {
  upsertWorkspaceChange: (change: WorkspaceChange) => void;
};

export type WorkspaceChangesSlice = WorkspaceChangesSliceState & WorkspaceChangesSliceActions;
