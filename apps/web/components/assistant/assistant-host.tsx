"use client";

import type { ReactNode } from "react";
import { QuickChatProvider } from "@/components/quick-chat/quick-chat-provider";
import { AssistantPanelProvider } from "./assistant-panel-host";

/**
 * The app's one assistant: it owns which conversation holds the assistant
 * panel and keeps quick chat sessions subscribed while the panel is closed.
 * `AssistantPanel` places the panel beside the page inside the shell.
 */
export function AssistantHost({ children }: { children: ReactNode }) {
  return (
    <AssistantPanelProvider>
      <QuickChatProvider>{children}</QuickChatProvider>
    </AssistantPanelProvider>
  );
}
