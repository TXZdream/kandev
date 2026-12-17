import { TaskDetailRoute as Detail } from "@/src/task-detail-route";
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { IconX, IconArrowsMaximize } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import {
  useAssistantPanelSurface,
  useAssistantPresentation,
} from "@/components/assistant/assistant-panel-host";
import { useTaskConversation, InTaskPanel } from "@/components/task/task-conversation-context";
import { useRouter } from "@/lib/routing/client-router";
import { linkToTask } from "@/lib/links";
import { useAppStore } from "@/components/state-provider";
import { QuickChatSheetHandle } from "@/components/quick-chat/quick-chat-header";

const button =
  "grid size-8 shrink-0 cursor-pointer place-items-center rounded-md hover:bg-accent focus-visible:ring-2 max-md:size-11 pointer-coarse:size-11";

export function TaskConversationPanel() {
  const panel = useTaskConversation();
  const target = panel?.target;
  const close = panel!.close;
  const host = useAssistantPresentation();
  const slot = useAssistantPanelSurface("task", !!target, close);
  const router = useRouter();
  const { t } = useTranslation();
  const frame = useRef<HTMLDivElement>(null);
  const session = useAppStore((s) =>
    s.tasks.activeTaskId === target?.taskId ? s.tasks.activeSessionId : null,
  );
  useEffect(() => {
    if (!slot || !target) return;
    frame.current?.focus({ preventScroll: true });
    function escape(event: KeyboardEvent) {
      if (
        event.key !== "Escape" ||
        event.defaultPrevented ||
        event.isComposing ||
        document.querySelector(
          '[role="dialog"][data-state="open"],[role="menu"],[role="listbox"],[data-radix-popper-content-wrapper]',
        )
      )
        return;
      close();
    }
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [slot, target, close]);
  if (!target || !slot) return null;
  return createPortal(
    <InTaskPanel.Provider value>
      <div
        data-testid="task-conversation-panel"
        ref={frame}
        tabIndex={-1}
        role="region"
        aria-label={t("task:taskChat")}
        className="flex min-h-0 flex-1 flex-col outline-none"
        onFocusCapture={(e) => {
          if (
            e.target.closest('[contenteditable="true"],textarea') &&
            window.matchMedia("(max-width: 767px)").matches
          )
            host?.setExpanded(true);
        }}
      >
        <div className="flex shrink-0 items-center gap-1 border-b bg-muted/20 px-2">
          <span className="mr-auto hidden text-xs text-muted-foreground md:block">
            {t("task:taskChat")}
          </span>
          <QuickChatSheetHandle testId="task-panel-handle" />
          <button
            type="button"
            className={button}
            data-testid="task-panel-full"
            title={t("common:openFullPage")}
            aria-label={t("common:openFullPage")}
            onClick={() =>
              router.replace(linkToTask(target.taskId, { sessionId: session ?? target.sessionId }))
            }
          >
            <IconArrowsMaximize className="size-4" />
          </button>
          <button
            type="button"
            className={button}
            data-testid="task-panel-close"
            aria-label={t("common:close")}
            onClick={close}
          >
            <IconX className="size-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-hidden">
          <Detail
            key={target.taskId + ":" + (target.sessionId ?? "")}
            taskId={target.taskId}
            sessionId={target.sessionId}
          />
        </div>
      </div>
    </InTaskPanel.Provider>,
    slot,
  );
}
