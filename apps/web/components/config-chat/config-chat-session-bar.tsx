"use client";

import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { IconRefresh } from "@tabler/icons-react";
import { Button } from "@kandev/ui/button";
import type { QuickChatSession } from "@/lib/state/slices/ui/types";
import { ConfigChatRestartConfirmation } from "./config-chat-restart-confirmation";

type Props = {
  session: QuickChatSession;
  busy: boolean;
  error: string | null;
  onRestart: (session: QuickChatSession) => void;
};

/**
 * The configuration conversation's own controls inside the assistant panel:
 * restarting its session so it picks up changed configuration. An unfinished
 * restart is reported by the conversation view itself; this bar reports only
 * an error that left the conversation in place.
 */
export function ConfigChatSessionBar({ session, busy, error, onRestart }: Props) {
  const { t } = useTranslation();
  const restartRef = useRef<HTMLButtonElement>(null);
  const [confirming, setConfirming] = useState<QuickChatSession | null>(null);
  const confirm = () => {
    if (confirming?.sessionId === session.sessionId && !busy) onRestart(confirming);
    setConfirming(null);
  };
  return (
    <div className="shrink-0 border-b" data-testid="config-chat-session-bar">
      <div className="flex items-center justify-between gap-2 px-3 py-1">
        <span className="truncate text-xs text-muted-foreground">
          {t("common:configurationChat")}
        </span>
        <Button
          ref={restartRef}
          type="button"
          size="sm"
          variant="ghost"
          className="h-7 cursor-pointer gap-1.5 max-md:min-h-11 [@media(pointer:coarse)]:min-h-11"
          disabled={busy || !session.taskId}
          onClick={() => setConfirming(session)}
        >
          <IconRefresh className="size-4" aria-hidden="true" />
          {t("configChat:restartSession")}
        </Button>
      </div>
      {error && (
        <div role="alert" className="border-t px-3 py-2 text-sm text-destructive">
          {error}
        </div>
      )}
      <ConfigChatRestartConfirmation
        open={confirming !== null}
        targetKey={session.sessionId}
        anchorRef={restartRef}
        onOpenChange={(open) => !open && setConfirming(null)}
        onConfirm={confirm}
      />
    </div>
  );
}
