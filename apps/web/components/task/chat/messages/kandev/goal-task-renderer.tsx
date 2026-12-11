"use client";

import { IconArrowUpRight, IconPlus } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import TaskLink from "@/components/routing/task-link";
import { useAppStore } from "@/components/state-provider";
import { KandevBody, KandevRow } from "./shared";
import { parseGoalTaskResult, type GoalTaskChoice } from "./goal-task-result";
import { pickString } from "./parse";
import type { KandevRenderer } from "./types";

function ChoiceChip({ label, value }: { label: string; value: string }) {
  return (
    <span className="inline-flex min-w-0 items-baseline gap-1.5 rounded-md border border-border/70 px-2 py-1 text-xs">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className="truncate font-medium">{value}</span>
    </span>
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
  repository,
  workflow,
  agentProfileId,
}: {
  taskId: string;
  title: string;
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
        {workflow && <ChoiceChip label={t("goalTaskWorkflow")} value={workflow.name} />}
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

export const CreateTaskFromGoalRenderer: KandevRenderer = ({ args, result, status }) => {
  const { t } = useTranslation("task");
  const parsed = parseGoalTaskResult(result);
  const title = parsed.task?.title ?? pickString(args, "title") ?? "";
  if (parsed.status === "resolved" && parsed.task) {
    return (
      <GoalTaskCard
        taskId={parsed.task.id}
        title={title}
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
