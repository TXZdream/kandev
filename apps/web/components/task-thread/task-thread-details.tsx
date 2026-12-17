"use client";

import { MarkdownComment } from "@/components/task/simple/markdown-comment";

import { useTranslation } from "react-i18next";
import { MRStatusChip } from "@/components/gitlab/mr-status-chip";
import { EditStagesButton } from "@/components/in-place-config/edit-stages-button";
import { TaskGraphButton } from "@/components/task-graph/task-graph-button";
import { ConversationUsageDisplay } from "@/components/task/chat/conversation-usage-display";
import {
  AutopilotChatChip,
  useTaskAutopilot,
} from "@/components/task/chat/task-autopilot-chat-chip";
import { ShareButton, shareableSessionStateClient } from "@/components/task/share/share-button";
import { TaskDependencyChip } from "@/components/task/task-dependency-chip";
import { WorkflowStepper } from "@/components/task/workflow-stepper";
import { useAppStore } from "@/components/state-provider";
import { useWorkflowStepsById } from "@/hooks/domains/kanban/use-workflow-steps-by-id";
import { useTaskOutcomes } from "@/hooks/domains/today-inbox/use-task-outcomes";
import type { TaskOutcomeState } from "@/lib/task-thread/outcome-state";
import type { Task } from "@/lib/types/http";
import { TaskThreadCodeHostNote, TaskThreadPRStatus } from "./task-thread-code-host";
import { TaskThreadOutcome } from "./task-thread-outcome";

export type TaskThreadDetailsProps = {
  task: Task;
  sessionId: string | null;
  outcome: TaskOutcomeState;
  onMoveStart: () => void;
  onMoveError: (error: unknown) => void;
};

function DetailsSection({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section className="space-y-1.5 border-b border-border/60 py-3 last:border-b-0">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </h3>
      <div>{children}</div>
    </section>
  );
}

/**
 * In-place task context view toggled from TaskThreadHeader without unmounting
 * the mounted conversation transcript or composer.
 */
export function TaskThreadDetails({
  task,
  sessionId,
  outcome,
  onMoveStart,
  onMoveError,
}: TaskThreadDetailsProps) {
  const { t } = useTranslation("task");
  const summary = useTaskOutcomes([task])[task.id];
  const steps = useWorkflowStepsById(task.workflow_id);
  const isAutopilot = useTaskAutopilot(task.id);
  const sessionState = useAppStore((state) =>
    sessionId ? (state.taskSessions.items[sessionId]?.state ?? null) : null,
  );
  const canShare = Boolean(sessionId && shareableSessionStateClient(sessionState));

  return (
    <div
      data-testid="task-thread-details"
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-3 pb-safe"
    >
      <DetailsSection label={t("taskDetailsOutcome")}>
        <div className="flex flex-wrap items-center gap-2">
          <TaskThreadOutcome state={outcome} />
          {summary && (
            <p className="max-w-[72ch] text-sm text-foreground" data-testid="task-thread-summary">
              {summary}
            </p>
          )}
        </div>
      </DetailsSection>

      {task.description && (
        <DetailsSection label={t("description")}>
          <div className="max-w-[72ch] overflow-x-auto wrap-anywhere">
            <MarkdownComment content={task.description} />
          </div>
        </DetailsSection>
      )}

      {steps.length > 0 && (
        <DetailsSection label={t("taskDetailsStages")}>
          <div className="flex min-w-0 items-center gap-2" data-testid="task-thread-stage">
            <div className="min-w-0 flex-1">
              <WorkflowStepper
                steps={steps}
                currentStepId={task.workflow_step_id ?? null}
                taskId={task.id}
                workflowId={task.workflow_id ?? null}
                taskState={task.state}
                isArchived={task.archived_at != null}
                onMoveStart={onMoveStart}
                onMoveError={onMoveError}
              />
            </div>
            <EditStagesButton workflowId={task.workflow_id} testId="task-thread-edit-stages" />
          </div>
        </DetailsSection>
      )}

      <DetailsSection label={t("taskDetailsCodeHost")}>
        <div className="flex flex-wrap items-center gap-2 empty:hidden">
          <TaskThreadCodeHostNote task={task} sessionId={sessionId} />
          <TaskThreadPRStatus taskId={task.id} />
          <MRStatusChip taskId={task.id} />
        </div>
      </DetailsSection>

      <DetailsSection label={t("taskDetailsInfo")}>
        <div className="flex flex-wrap items-center gap-2">
          <TaskDependencyChip taskId={task.id} />
          {isAutopilot && <AutopilotChatChip />}
          <TaskGraphButton taskId={task.id} />
          {sessionId && (
            <ConversationUsageDisplay taskId={task.id} sessionId={sessionId} detailActive />
          )}
          {canShare && sessionId && <ShareButton taskId={task.id} sessionId={sessionId} />}
        </div>
      </DetailsSection>
    </div>
  );
}
