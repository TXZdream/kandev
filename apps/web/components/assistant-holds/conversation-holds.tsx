"use client";

import { useAppStore } from "@/components/state-provider";
import { useOpenAssistantHolds } from "@/hooks/domains/assistant-holds/use-assistant-holds";
import { ConfirmationCard } from "./confirmation-card";

export function ConversationHolds({ sessionId }: { sessionId: string }) {
  const workspaceId = useAppStore((s) => s.workspaces.activeId);
  const holds = useOpenAssistantHolds(workspaceId, sessionId);
  if (holds.length === 0) return null;
  return (
    <div className="space-y-2 border-b border-border px-3 py-2" data-testid="conversation-holds">
      {holds.map((hold) => (
        <div key={hold.id} tabIndex={-1} id={"assistant-hold-" + hold.id}>
          <ConfirmationCard hold={hold} />
        </div>
      ))}
    </div>
  );
}
