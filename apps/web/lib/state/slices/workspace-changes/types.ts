import type { AssistantHold } from "@/lib/types/assistant-hold";
import type { WorkspaceChange } from "@/lib/types/workspace-change";

export type WorkspaceChangesSliceState = {
  workspaceChanges: {
    /** Changes an assistant conversation made, oldest first. */
    bySession: Record<string, WorkspaceChange[] | undefined>;
    /** Session results can arrive before the receipt. */
    applicationResults: Record<string, "effective" | "failed" | undefined>;
    /** Irreversible assistant actions, open or resolved, by hold ID. */
    holdsById: Record<string, AssistantHold | undefined>;
  };
};

export type WorkspaceChangesSliceActions = {
  upsertWorkspaceChange: (change: WorkspaceChange) => void;
  /** Ends a change's applying state once every affected session has it. */
  markWorkspaceChangeApplyFailed: (changeId: string) => void;
  markWorkspaceChangeEffective: (changeId: string) => void;
  upsertAssistantHold: (hold: AssistantHold) => void;
  /** Replaces the workspace's open holds with a fresh server list. */
  setOpenAssistantHolds: (
    workspaceId: string,
    holds: AssistantHold[],
    atRequest: WorkspaceChangesSliceState["workspaceChanges"]["holdsById"],
  ) => void;
};

export type WorkspaceChangesSlice = WorkspaceChangesSliceState & WorkspaceChangesSliceActions;
