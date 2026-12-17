"use client";

import { TaskUpdateIndicator } from "@/components/task/task-updates";
import { useTaskConversation } from "@/components/task/task-conversation-context";
import { useTranslation } from "react-i18next";
import { useVisibleTaskOutcome } from "@/hooks/domains/today-inbox/use-task-outcomes";
import TaskLink from "@/components/routing/task-link";
import { formatRelativeTime } from "@/lib/i18n/formats";
import { IconAlertCircle, IconCircleCheck, IconLoader2 } from "@tabler/icons-react";
import type { Task } from "@/lib/types/http";

/** The first sentence of the task's description, as the row's one-line summary. */
function firstSentence(text: string): string {
  const line = text.trim().split("\n")[0] ?? "";
  const match = line.match(/^.*?[.!?](\s|$)/);
  return (match ? match[0] : line).trim();
}

export function TodayTaskRow({
  task,
  showOutcome = false,
  attention = false,
}: {
  task: Task;
  showOutcome?: boolean;
  attention?: boolean;
}) {
  const panel = useTaskConversation();
  const { t } = useTranslation();
  const { ref, outcome } = useVisibleTaskOutcome(task, showOutcome);
  const permission =
    (task.task_pending_action ?? task.primary_session_pending_action) === "permission";
  const reason = permission ? t("task:permissionRequested") : t("task:blocked");
  const progressIcon = showOutcome ? IconCircleCheck : IconLoader2;
  const Icon = attention ? IconAlertCircle : progressIcon;
  const summary = attention ? reason : (outcome ?? firstSentence(task.description ?? ""));
  return (
    <TaskLink
      ref={ref}
      onClick={(e) => {
        if (
          panel &&
          !e.defaultPrevented &&
          e.button === 0 &&
          !e.metaKey &&
          !e.ctrlKey &&
          !e.altKey &&
          !e.shiftKey
        ) {
          e.preventDefault();
          panel.open(task.id);
        }
      }}
      taskId={task.id}
      aria-current={panel?.target?.taskId === task.id ? "true" : undefined}
      className="aria-current:bg-accent flex items-center gap-3 px-4 py-2.5 outline-none motion-safe:transition-colors hover:bg-foreground/5 focus-visible:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-ring/50 max-md:min-h-11 [@media(pointer:coarse)]:min-h-11"
      data-testid="today-task-row"
      data-task-id={task.id}
    >
      <span className="flex size-5 shrink-0 items-center justify-center" aria-hidden="true">
        <Icon className="size-4" />
      </span>
      <TaskUpdateIndicator
        id={task.id}
        state={task.state}
        step={task.workflow_step_id}
        updatedAt={task.updated_at}
        summary={task.status_summary}
      />{" "}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{task.title}</span>
        {summary && <span className="block truncate text-xs text-muted-foreground">{summary}</span>}
      </span>
      <time
        dateTime={task.updated_at}
        className="shrink-0 text-xs tabular-nums text-muted-foreground"
      >
        {formatRelativeTime(task.updated_at)}
      </time>
    </TaskLink>
  );
}
