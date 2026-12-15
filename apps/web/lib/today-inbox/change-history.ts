import type { AssistantHold } from "@/lib/types/assistant-hold";
import type { WorkspaceChange } from "@/lib/types/workspace-change";

export type ChangeHistoryEntry = { key: string; at: string } & (
  | { change: WorkspaceChange }
  | { hold: AssistantHold }
);

export type ChangeHistoryPage = { entries: ChangeHistoryEntry[]; next?: string };
