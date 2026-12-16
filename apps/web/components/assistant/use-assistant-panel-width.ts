import { useCallback, useEffect, useState } from "react";
import { useSidePanelWidth } from "@/hooks/use-side-panel-width";
import { getLocalStorage, setLocalStorage } from "@/lib/local-storage";

export const ASSISTANT_WIDTH_STORAGE_KEY = "kandev.assistant.width";
export const ASSISTANT_CHAT_WIDTH_STORAGE_KEY = "kandev.assistant.chat.width";

function readStoredChatWidth(): number | undefined {
  const stored = getLocalStorage<number | null>(ASSISTANT_CHAT_WIDTH_STORAGE_KEY, null);
  return typeof stored === "number" && Number.isFinite(stored) && stored > 0 ? stored : undefined;
}

/** The assistant panel's chosen width, shared by non-chat surfaces it hosts. */
export function useAssistantPanelWidth() {
  return useSidePanelWidth(ASSISTANT_WIDTH_STORAGE_KEY);
}

/**
 * The chat assistant's custom desktop width. Returns `undefined` when unset so
 * `RightSidePanel` defaults to half usable content width, and persists dragged
 * widths across close and reopen.
 */
export function useAssistantChatWidth() {
  const [widthPx, setWidthPx] = useState<number | undefined>(() => readStoredChatWidth());

  useEffect(() => {
    setWidthPx(readStoredChatWidth());
  }, []);

  const updateWidth = useCallback((next: number) => {
    setWidthPx(next);
    setLocalStorage(ASSISTANT_CHAT_WIDTH_STORAGE_KEY, next);
  }, []);

  return { widthPx, updateWidth };
}
