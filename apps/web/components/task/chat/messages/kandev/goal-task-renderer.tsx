"use client";

import { useRef, useState } from "react";
import { IconArrowUpRight, IconChevronDown, IconPlus } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import TaskLink from "@/components/routing/task-link";
import { useAppStore } from "@/components/state-provider";
import { ChangeWorkflowDialog } from "@/components/task/change-workflow-dialog";
import type { WorkspaceChange } from "@/lib/types/workspace-change";
import { currentTaskWorkflow } from "./current-task-workflow";
import { KandevBody, KandevRow } from "./shared";
import { parseGoalTaskResult, type GoalTaskChoice } from "./goal-task-result";
import { pickString } from "./parse";
import type { KandevRenderer } from "./types";

function ChoiceChip({ label, value }: { label: string; value: string }) {
  return (
    <span className={CHIP_CLASS}>
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className="truncate font-medium">{value}</span>
    </span>
  );
}

const CHIP_CLASS =
  "inline-flex min-w-0 items-baseline gap-1.5 rounded-md border border-border/70 px-2 py-1 text-xs";
const NO_CHANGES: WorkspaceChange[] = [];

/** A chip the user can change; opens the existing change-workflow flow. */
function WorkflowChip({
  taskId,
  workspaceId,
  sessionId,
  created,
}: {
  taskId: string;
  workspaceId: string;
  sessionId?: string;
  created: GoalTaskChoice;
}) {
  const { t } = useTranslation("task");
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const changes = useAppStore((state) =>
    sessionId ? (state.workspaceChanges.bySession[sessionId] ?? NO_CHANGES) : NO_CHANGES,
  );
  const workflow = currentTaskWorkflow(changes, taskId, created) ?? created;
  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`${CHIP_CLASS} cursor-pointer items-center outline-none transition-colors hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring/50 max-md:min-h-11 [@media(pointer:coarse)]:min-h-11`}
        aria-label={t("goalTaskChangeWorkflow", { name: workflow.name })}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        data-testid="goal-task-workflow-chip"
      >
        <span className="shrink-0 text-muted-foreground">{t("goalTaskWorkflow")}</span>
        <span className="truncate font-medium">{workflow.name}</span>
        <IconChevronDown className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
      </button>
      <ChangeWorkflowDialog
        open={open}
        onOpenChange={setOpen}
        taskId={open ? taskId : null}
        workspaceId={workspaceId}
        focusReturnRef={triggerRef}
        originSessionId={sessionId}
      />
    </>
  );
}

function useAgentProfileLabel(profileId: string | undefined): string | undefined {
  return useAppStore((state) => {
    if (!profileId) return undefined;
    const profile = state.agentProfiles.items.find((item) => item.id === profileId);
    return profile ? `${profile.agent_name} / ${profile.label}` : undefined;
  });
}

function GoalTaskCard({
  taskId,
  title,
  workspaceId,
  sessionId,
  repository,
  workflow,
  agentProfileId,
}: {
  taskId: string;
  title: string;
  workspaceId?: string;
  sessionId?: string;
  repository?: GoalTaskChoice;
  workflow?: GoalTaskChoice;
  agentProfileId?: string;
}) {
  const { t } = useTranslation("task");
  const agentLabel = useAgentProfileLabel(agentProfileId) ?? t("goalTaskWorkspaceDefaultAgent");
  return (
    <section
      className="my-2 rounded-lg border border-border bg-card px-4 py-3"
      aria-label={t("goalTaskCardLabel")}
      data-testid="goal-task-card"
    >
      <p className="text-xs text-muted-foreground">{t("goalTaskCreated")}</p>
      <TaskLink
        taskId={taskId}
        className="mt-0.5 inline-flex max-w-full items-center gap-1 text-sm font-medium outline-none hover:underline focus-visible:underline max-md:min-h-11 [@media(pointer:coarse)]:min-h-11"
      >
        <span className="truncate">{title}</span>
        <IconArrowUpRight className="size-3.5 shrink-0" aria-hidden="true" />
      </TaskLink>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {repository && <ChoiceChip label={t("goalTaskRepository")} value={repository.name} />}
        {workflow && workspaceId && (
          <WorkflowChip
            taskId={taskId}
            workspaceId={workspaceId}
            sessionId={sessionId}
            created={workflow}
          />
        )}
        {workflow && !workspaceId && (
          <ChoiceChip label={t("goalTaskWorkflow")} value={workflow.name} />
        )}
        <ChoiceChip label={t("goalTaskAgent")} value={agentLabel} />
      </div>
    </section>
  );
}

function goalSummary(
  status: string | undefined,
  candidates: GoalTaskChoice[],
  t: (key: string, options?: Record<string, unknown>) => string,
): string | undefined {
  if (status === "ambiguous") {
    return t("goalTaskAmbiguous", { names: candidates.map((item) => item.name).join(", ") });
  }
  if (status === "no_repository") return t("goalTaskNoRepository");
  if (status === "no_workflow") return t("goalTaskNoWorkflow");
  return undefined;
}

export const CreateTaskFromGoalRenderer: KandevRenderer = ({ args, result, status, sessionId }) => {
  const { t } = useTranslation("task");
  const parsed = parseGoalTaskResult(result);
  const title = parsed.task?.title ?? pickString(args, "title") ?? "";
  if (parsed.status === "resolved" && parsed.task) {
    return (
      <GoalTaskCard
        taskId={parsed.task.id}
        title={title}
        workspaceId={parsed.workspaceId}
        sessionId={sessionId}
        repository={parsed.repository}
        workflow={parsed.workflow}
        agentProfileId={parsed.agentProfileId}
      />
    );
  }
  const summary = goalSummary(parsed.status, parsed.candidates, t) ?? title;
  return (
    <KandevRow
      Icon={IconPlus}
      title={t("goalTaskToolTitle")}
      summary={<span className="truncate max-w-[60ch]">{summary}</span>}
      status={status}
      hasExpandableContent={false}
    >
      <KandevBody>{null}</KandevBody>
    </KandevRow>
  );
};
