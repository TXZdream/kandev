import { useSidePanelWidth } from "@/hooks/use-side-panel-width";

export const ASSISTANT_WIDTH_STORAGE_KEY = "kandev.assistant.width";

/** The assistant panel's chosen width, shared by every surface it hosts. */
export function useAssistantPanelWidth() {
  return useSidePanelWidth(ASSISTANT_WIDTH_STORAGE_KEY);
}
