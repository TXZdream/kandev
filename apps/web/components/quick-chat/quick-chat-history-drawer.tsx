"use client";

import { IconX } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { Button } from "@kandev/ui/button";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from "@kandev/ui/drawer";
import { QuickChatHistoryList, type QuickChatHistoryListProps } from "./quick-chat-history-sidebar";

type QuickChatHistoryDrawerProps = QuickChatHistoryListProps & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function QuickChatHistoryDrawer({
  open,
  onOpenChange,
  onSelectSession,
  onNewChat,
  ...rest
}: QuickChatHistoryDrawerProps) {
  const { t } = useTranslation();

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent
        data-testid="quick-chat-history-drawer"
        className="flex max-h-[85dvh] flex-col overflow-hidden pb-safe"
      >
        <DrawerHeader className="flex shrink-0 flex-row items-center justify-between border-b px-3 py-2 text-left">
          <DrawerTitle className="text-sm font-semibold">{t("chat:conversations")}</DrawerTitle>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t("common:close")}
            className="size-11 shrink-0 cursor-pointer"
            onClick={() => onOpenChange(false)}
          >
            <IconX className="size-4" aria-hidden="true" />
          </Button>
        </DrawerHeader>
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <QuickChatHistoryList
            {...rest}
            onSelectSession={(sessionId) => {
              onSelectSession(sessionId);
              onOpenChange(false);
            }}
            onNewChat={() => {
              onNewChat();
              onOpenChange(false);
            }}
          />
        </div>
      </DrawerContent>
    </Drawer>
  );
}
