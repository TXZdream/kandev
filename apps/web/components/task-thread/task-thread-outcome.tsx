"use client";

import {
  IconAlertCircle,
  IconCircleCheck,
  IconCircleDashed,
  IconCircleX,
  IconClipboardCheck,
  IconLoader2,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/components/state-provider";
import { useTaskMRs } from "@/hooks/domains/gitlab/use-task-mr";
import { useTaskPR } from "@/hooks/domains/github/use-task-pr";
import { taskOutcomeState, type TaskOutcomeState } from "@/lib/task-thread/outcome-state";
import type { Task } from "@/lib/types/http";

const OUTCOME_KEYS: Record<TaskOutcomeState, string> = {
  working: "taskThreadOutcomeWorking",
  needs_you: "taskThreadOutcomeNeedsYou",
  ready_for_review: "taskThreadOutcomeReady",
  done: "taskThreadOutcomeDone",
  failed: "taskThreadOutcomeFailed",
  idle: "taskThreadOutcomeIdle",
};

const OUTCOME_ICONS = {
  working: IconLoader2,
  needs_you: IconAlertCircle,
  ready_for_review: IconClipboardCheck,
  done: IconCircleCheck,
  failed: IconCircleX,
  idle: IconCircleDashed,
};

const OUTCOME_TONES: Record<TaskOutcomeState, string> = {
  working: "text-primary",
  needs_you: "rounded-sm bg-slip-question px-1.5 py-0.5 text-slip-question-foreground",
  ready_for_review: "text-emerald-800 dark:text-emerald-400",
  done: "text-muted-foreground",
  failed: "text-destructive",
  idle: "text-muted-foreground",
};

export function useTaskOutcomeState(task: Task, openHolds: number): TaskOutcomeState {
  const sessionState = useAppStore((state) =>
    task.primary_session_id
      ? (state.taskSessions.items[task.primary_session_id]?.state ?? task.primary_session_state)
      : task.primary_session_state,
  );
  const { prs } = useTaskPR(task.id);
  const mrs = useTaskMRs(task.id, task.workspace_id);
  return taskOutcomeState({
    taskState: task.state,
    sessionState,
    pendingAction: task.primary_session_pending_action ?? task.task_pending_action,
    openHolds,
    prs: Array.isArray(prs) ? prs : [],
    mrs,
  });
}

/** The header's one-word outcome, the first thing a returning user reads. */
export function TaskThreadOutcome({ state }: { state: TaskOutcomeState }) {
  const { t } = useTranslation("task");
  const Icon = OUTCOME_ICONS[state];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide",
        OUTCOME_TONES[state],
      )}
      data-testid="task-thread-outcome"
      data-state={state}
    >
      <Icon className="size-3.5 shrink-0" aria-hidden />
      {t(OUTCOME_KEYS[state])}
    </span>
  );
}
