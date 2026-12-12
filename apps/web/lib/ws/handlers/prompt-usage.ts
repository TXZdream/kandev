import type { StoreApi } from "zustand";
import type { AppState } from "@/lib/state/store";
import type { WsHandlers } from "@/lib/ws/handlers/types";
import type { SessionUsageUpdatedPayload } from "@/lib/types/session-runtime-payloads";

export function registerPromptUsageHandlers(store: StoreApi<AppState>): WsHandlers {
  return {
    "session.usage_updated": (message) => {
      const payload = message.payload as SessionUsageUpdatedPayload | undefined;
      if (!payload?.session_id) return;
      store.getState().bumpSessionUsageInvalidation(payload.session_id);
    },
  };
}
