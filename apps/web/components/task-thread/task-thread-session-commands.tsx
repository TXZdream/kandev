"use client";

import { useMemo, useState } from "react";
import { IconMessagePlus, IconPlayerStop } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { useAppStore } from "@/components/state-provider";
import { NewSessionDialog } from "@/components/task/new-session-dialog";
import { useRegisterCommands } from "@/hooks/use-register-commands";
import { searchKeywords } from "@/lib/commands/search-keywords";
import type { CommandItem } from "@/lib/commands/types";
import { stopSessionTurn } from "@/lib/coordinator/stop-turn";

/** Command palette entries for the agent working on the open task. */
export function TaskThreadSessionCommands({
  taskId,
  sessionId,
}: {
  taskId: string;
  sessionId: string | null;
}) {
  const { t } = useTranslation();
  const [newAgentOpen, setNewAgentOpen] = useState(false);
  // Quick Chat offers its own cancel command while it is open.
  const canCancel = useAppStore(
    (state) =>
      sessionId !== null &&
      state.taskSessions.items[sessionId]?.state === "RUNNING" &&
      !state.quickChat.isOpen,
  );
  const commands = useMemo<CommandItem[]>(() => {
    const group = t("common:commandGroupAgent");
    const items: CommandItem[] = [
      {
        id: "agent-new",
        label: t("common:commandNewAgent"),
        group,
        icon: <IconMessagePlus className="size-3.5" />,
        keywords: searchKeywords(t, "common:commandNewAgentKeywords"),
        action: () => setNewAgentOpen(true),
        priority: 0,
      },
    ];
    if (canCancel && sessionId) {
      items.unshift({
        id: "session-cancel",
        label: t("common:commandCancelTurn"),
        group,
        icon: <IconPlayerStop className="size-3.5" />,
        keywords: searchKeywords(t, "common:commandCancelTurnKeywords"),
        action: () => {
          stopSessionTurn(sessionId).catch((error) =>
            console.error("Failed to cancel agent turn:", error),
          );
        },
        priority: 0,
      });
    }
    return items;
  }, [canCancel, sessionId, t]);
  useRegisterCommands(commands);
  return <NewSessionDialog open={newAgentOpen} onOpenChange={setNewAgentOpen} taskId={taskId} />;
}
