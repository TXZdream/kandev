import type { StoreApi } from "zustand";
import type { AppState } from "@/lib/state/store";
import type { WsHandlers } from "@/lib/ws/handlers/types";
import type { AgentCapabilitiesPayload } from "@/lib/types/backend";

export function registerAgentCapabilitiesHandlers(store: StoreApi<AppState>): WsHandlers {
  return {
    "session.agent_capabilities": (message) => {
      const payload = message.payload as AgentCapabilitiesPayload | undefined;
      if (!payload?.session_id) {
        return;
      }
      syncPromptSuggestionSource(store, payload);
    },
  };
}

/** Mirrors the backend's prompt_suggestion_source metadata so the composer
 *  shows or hides native suggestions without a reload. The effective
 *  `supports_prompt_suggestions` value is the only capability input here:
 *  `native_prompt_suggestions_supported` is provider evidence and must never
 *  enable the composer on its own. */
function syncPromptSuggestionSource(store: StoreApi<AppState>, payload: AgentCapabilitiesPayload) {
  const session = store.getState().taskSessions.items[payload.session_id];
  if (!session) return;
  const current = session.metadata?.prompt_suggestion_source;
  const native = Boolean(payload.supports_prompt_suggestions);
  if (!native && current !== "native") return;
  const next = native ? "native" : "none";
  if (current === next) return;
  store.getState().setTaskSession({
    ...session,
    metadata: { ...(session.metadata ?? {}), prompt_suggestion_source: next },
  });
}
