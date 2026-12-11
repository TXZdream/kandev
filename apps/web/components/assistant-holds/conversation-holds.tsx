"use client";

import { useMemo } from "react";
import { useAppStore } from "@/components/state-provider";
import { useLoadOpenAssistantHolds } from "@/hooks/domains/assistant-holds/use-assistant-holds";
import type { AssistantHold } from "@/lib/types/assistant-hold";
import { ConfirmationCard } from "./confirmation-card";

/** Resolved holds beyond this count stay in the workspace history, not the chat. */
const VISIBLE_HOLDS = 3;

/** This conversation's held actions, open ones with Confirm and Cancel. */
export function ConversationHolds({ sessionId }: { sessionId: string }) {
  const workspaceId = useAppStore((state) => state.workspaces.activeId);
  useLoadOpenAssistantHolds(workspaceId);
  const holdsById = useAppStore((state) => state.workspaceChanges.holdsById);
  const holds = useMemo(
    () =>
      Object.values(holdsById)
        .filter((hold): hold is AssistantHold => hold?.session_id === sessionId)
        .sort((a, b) => a.created_at.localeCompare(b.created_at))
        .slice(-VISIBLE_HOLDS),
    [holdsById, sessionId],
  );
  if (holds.length === 0) return null;
  return (
    <div className="space-y-2 border-t border-border px-3 py-2" data-testid="conversation-holds">
      {holds.map((hold) => (
        <ConfirmationCard key={hold.id} hold={hold} />
      ))}
    </div>
  );
}
