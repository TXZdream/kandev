"use client";

import { useRef } from "react";
import {
  IconLayoutSidebar,
  IconMaximize,
  IconMenu2,
  IconMinimize,
  IconPlus,
  IconX,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { Button } from "@kandev/ui/button";
import { useAssistantPresentation } from "@/components/assistant/assistant-panel-host";
import { useResponsiveBreakpoint } from "@/hooks/use-responsive-breakpoint";

const HEADER_ICON_BTN = "size-7 shrink-0 cursor-pointer p-0 max-md:size-11 pointer-coarse:size-11";
const DRAG_THRESHOLD_PX = 40;

export function QuickChatSheetHandle({ testId = "quick-chat-sheet-handle" }: { testId?: string }) {
  const { t } = useTranslation();
  const host = useAssistantPresentation();
  const startY = useRef<number | null>(null);

  if (!host) return null;

  return (
    <button
      type="button"
      aria-label={t("chat:resizeAssistantSheet")}
      data-testid={testId}
      onClick={() => host.setExpanded(!host.expanded)}
      onTouchStart={(event) => {
        startY.current = event.touches.length === 1 ? event.touches[0].clientY : null;
      }}
      onTouchEnd={(event) => {
        const originY = startY.current;
        startY.current = null;
        if (originY === null) return;
        const deltaY = originY - event.changedTouches[0].clientY;
        if (Math.abs(deltaY) >= DRAG_THRESHOLD_PX) {
          host.setExpanded(deltaY > 0);
        }
      }}
      className="flex min-h-11 w-full shrink-0 touch-none cursor-ns-resize items-center justify-center bg-muted/20 outline-none focus-visible:ring-2 focus-visible:ring-ring md:hidden"
    >
      <span className="h-1.5 w-10 rounded-full bg-muted-foreground/35" aria-hidden="true" />
    </button>
  );
}

function SizeButton() {
  const host = useAssistantPresentation();
  const { t } = useTranslation();
  if (!host) return null;
  const Icon = host.expanded ? IconMinimize : IconMaximize;
  const label = host.expanded ? t("today:restore") : t("today:expand");
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className={HEADER_ICON_BTN}
      aria-label={label}
      title={label}
      aria-pressed={host.expanded}
      data-testid="assistant-size"
      onClick={() => host.setExpanded(!host.expanded)}
    >
      <Icon className="size-4" aria-hidden="true" />
    </Button>
  );
}

export type QuickChatHeaderProps = {
  activeTitle: string;
  historyOpen: boolean;
  onToggleHistory: () => void;
  onNewChat: () => void;
  onCloseModal?: () => void;
};

export function QuickChatHeader({
  activeTitle,
  historyOpen,
  onToggleHistory,
  onNewChat,
  onCloseModal,
}: QuickChatHeaderProps) {
  const { t } = useTranslation();
  const { isMobile } = useResponsiveBreakpoint();
  const historyLabel = historyOpen ? t("chat:hideConversations") : t("chat:showConversations");
  const HistoryIcon = isMobile ? IconMenu2 : IconLayoutSidebar;

  return (
    <div className="shrink-0">
      {isMobile && onCloseModal && <QuickChatSheetHandle />}
      <header
        data-testid="quick-chat-header"
        className="flex min-w-0 items-center gap-1 border-b bg-muted/20 px-2 py-1"
      >
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label={historyLabel}
          title={historyLabel}
          aria-expanded={historyOpen}
          data-testid="quick-chat-history-toggle"
          className={HEADER_ICON_BTN}
          onClick={onToggleHistory}
        >
          <HistoryIcon className="size-4" aria-hidden="true" />
        </Button>
        <h2
          data-testid="quick-chat-active-title"
          title={activeTitle}
          className="min-w-0 flex-1 truncate px-1 text-xs font-medium text-foreground"
        >
          {activeTitle}
        </h2>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label={t("sidebar:quickChatNewAgent")}
          title={t("sidebar:quickChatNewAgent")}
          data-testid="quick-chat-new-agent"
          className={HEADER_ICON_BTN}
          onClick={onNewChat}
        >
          <IconPlus className="size-4" aria-hidden="true" />
        </Button>
        {onCloseModal && <SizeButton />}
        {onCloseModal && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className={HEADER_ICON_BTN}
            onClick={onCloseModal}
            aria-label={t("sidebar:quickChatClose")}
            title={t("sidebar:quickChatClose")}
            data-testid="quick-chat-close"
          >
            <IconX className="size-4" aria-hidden="true" />
          </Button>
        )}
      </header>
    </div>
  );
}
