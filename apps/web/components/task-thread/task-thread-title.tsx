"use client";

import { lazy, Suspense, useRef, useState } from "react";
import { IconChevronDown } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { useAppStore } from "@/components/state-provider";
import { useResponsiveBreakpoint } from "@/hooks/use-responsive-breakpoint";
import type { Task } from "@/lib/types/http";

const TaskPicker = lazy(() =>
  import("@/components/task/mobile/session-task-switcher-sheet").then((module) => ({
    default: module.SessionTaskSwitcherSheet,
  })),
);

/**
 * The task title. On a phone, where the sidebar is hidden, it is the button
 * that opens the task picker. The picker stays mounted once opened so its
 * dialogs keep their drafts when the phone rotates.
 */
export function TaskThreadTitle({ task }: { task: Task }) {
  const { t } = useTranslation();
  const { isMobile } = useResponsiveBreakpoint();
  const workflowId = useAppStore((state) => state.workflows.activeId);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [requested, setRequested] = useState(false);
  return (
    <>
      <h1 className="truncate text-base font-semibold" data-testid="task-thread-title">
        {isMobile ? (
          <button
            ref={trigger}
            type="button"
            className="flex h-11 w-full min-w-11 cursor-pointer items-center gap-1 rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50"
            onClick={() => {
              setRequested(true);
              setOpen(true);
            }}
            aria-haspopup="dialog"
            aria-expanded={open}
            aria-label={t("task:openTaskSwitcherFor", { title: task.title })}
            data-testid="mobile-task-picker-trigger"
          >
            <span className="truncate">{task.title}</span>
            <IconChevronDown className="size-4 shrink-0" aria-hidden="true" />
          </button>
        ) : (
          task.title
        )}
      </h1>
      {requested && (
        <Suspense fallback={null}>
          <TaskPicker
            workspaceId={task.workspace_id}
            workflowId={workflowId}
            open={open}
            onOpenChange={setOpen}
            presentation={isMobile ? "drawer" : "sheet"}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              trigger.current?.focus({ preventScroll: true });
            }}
          />
        </Suspense>
      )}
    </>
  );
}
