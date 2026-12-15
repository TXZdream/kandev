import type { StoreApi } from "zustand";
import type { AppState } from "@/lib/state/store";
import type { WsHandlers } from "@/lib/ws/handlers/types";

export function registerWorkspaceChangesHandlers(store: StoreApi<AppState>): WsHandlers {
  return {
    "workspace.change.applied": (message) => {
      store.getState().upsertWorkspaceChange(message.payload.change);
    },
    "workspace.change.undone": (message) => {
      store.getState().upsertWorkspaceChange(message.payload.change);
    },
    "workspace.change.effective": (message) => {
      store.getState().markWorkspaceChangeEffective(message.payload.change_id);
    },
    "workspace.change.apply_failed": (message) => {
      store.getState().markWorkspaceChangeApplyFailed(message.payload.change_id);
    },
    "assistant.hold.created": (message) => {
      store.getState().upsertAssistantHold(message.payload.hold);
    },
    "assistant.hold.updated": (message) => {
      store.getState().upsertAssistantHold(message.payload.hold);
    },
  };
}
