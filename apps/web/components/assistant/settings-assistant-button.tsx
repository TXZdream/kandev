"use client";

import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";
import { IconSparkles } from "@tabler/icons-react";
import { Button } from "@kandev/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@kandev/ui/tooltip";
import { useAppStore } from "@/components/state-provider";
import { captureQuickChatLauncherFocus } from "@/components/quick-chat/quick-chat-focus";
import { isQuickChatSetupSessionId } from "@/lib/state/slices/ui/quick-chat-session";

/**
 * Opens the assistant on its configuration conversation for the workspace:
 * the existing one when there is one, otherwise a new configuration setup.
 */
export function SettingsAssistantButton({ workspaceId }: { workspaceId: string | null }) {
  const { t } = useTranslation();
  const { sessions, openQuickChat } = useAppStore(
    useShallow((state) => ({
      sessions: state.quickChat.sessions,
      openQuickChat: state.openQuickChat,
    })),
  );
  const open = useCallback(() => {
    if (!workspaceId) return;
    captureQuickChatLauncherFocus({ silent: false });
    const session = sessions.find(
      (item) =>
        item.workspaceId === workspaceId &&
        item.kind === "config" &&
        !isQuickChatSetupSessionId(item.sessionId),
    );
    if (session) openQuickChat(session.sessionId, workspaceId, session.agentProfileId, "config");
    else openQuickChat("", workspaceId, undefined, "config");
  }, [openQuickChat, sessions, workspaceId]);

  if (!workspaceId) return null;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          size="icon"
          variant="ghost"
          className="size-9 shrink-0 cursor-pointer max-md:size-11 [@media(pointer:coarse)]:size-11"
          aria-label={t("common:configurationChat")}
          data-testid="settings-assistant-button"
          onClick={open}
        >
          <IconSparkles className="h-5 w-5" />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom">
        <p className="font-medium">{t("common:configurationChat")}</p>
        <p className="text-xs text-muted-foreground">{t("configChat:tagline")}</p>
      </TooltipContent>
    </Tooltip>
  );
}
