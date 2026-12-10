"use client";

import { useCallback, type FormEvent, type KeyboardEvent, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { IconArrowUp } from "@tabler/icons-react";
import { Button } from "@kandev/ui/button";
import { useAppStore } from "@/components/state-provider";
import { captureQuickChatLauncherFocus } from "@/components/quick-chat/quick-chat-focus";

/**
 * The one place to start work: the goal goes to a new assistant conversation,
 * which opens beside the page with the text ready to send.
 */
export function TodayComposer({
  workspaceId,
  value,
  onChange,
  inputRef,
}: {
  workspaceId: string;
  value: string;
  onChange: (value: string) => void;
  inputRef: RefObject<HTMLTextAreaElement | null>;
}) {
  const { t } = useTranslation();
  const seedQuickChatSetup = useAppStore((state) => state.seedQuickChatSetup);
  const openQuickChat = useAppStore((state) => state.openQuickChat);
  const goal = value.trim();

  const send = useCallback(() => {
    if (!goal) return;
    seedQuickChatSetup(workspaceId, goal);
    captureQuickChatLauncherFocus({ silent: false });
    openQuickChat("", workspaceId);
    onChange("");
  }, [goal, onChange, openQuickChat, seedQuickChatSetup, workspaceId]);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    send();
  };
  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      send();
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="flex items-end gap-2 rounded-lg border border-border bg-card p-2 shadow-sm focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/30"
      data-testid="today-composer"
    >
      <textarea
        ref={inputRef}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={handleKeyDown}
        rows={1}
        aria-label={t("today:composerLabel")}
        placeholder={t("today:composerPlaceholder")}
        className="max-h-40 min-h-9 flex-1 resize-none bg-transparent px-2 py-1.5 text-sm outline-none [field-sizing:content] placeholder:text-muted-foreground max-md:text-base"
        data-testid="today-composer-input"
      />
      <Button
        type="submit"
        size="icon"
        disabled={!goal}
        aria-label={t("today:composerSend")}
        className="size-9 shrink-0 cursor-pointer max-md:size-11 [@media(pointer:coarse)]:size-11"
        data-testid="today-composer-send"
      >
        <IconArrowUp className="size-4" />
      </Button>
    </form>
  );
}
