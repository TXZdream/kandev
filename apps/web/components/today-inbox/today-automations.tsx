"use client";

import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { IconArrowUpRight, IconAlertCircle, IconCircleCheck, IconClock } from "@tabler/icons-react";
import Link from "@/components/routing/app-link";
import { useWorkspaceAutomations } from "@/components/runs/use-workspace-automations";
import { useAutomationSummaries } from "@/components/runs/use-automation-summaries";
import { useLiveRefresh } from "@/components/runs/use-live-refresh";
import { useAutomationRunRecorded } from "@/components/runs/use-automation-run-recorded";
import { buildAutomationRows, type AutomationRow } from "@/components/runs/automation-rows";
import { statusLabelKey } from "@/components/runs/run-status";
import { workspaceSettingsHref } from "@/lib/settings/workspace-settings-tabs";
import { TodayGroup, TodayEmptyLine } from "./today-group";

function failed({ lastRun }: AutomationRow) {
  return lastRun?.status === "failed" || lastRun?.status === "retry_scheduling_failed";
}

export function useTodayAutomations(workspaceId: string) {
  const list = useWorkspaceAutomations(workspaceId);
  const activity = useAutomationSummaries(workspaceId);
  const rows = useMemo(
    () =>
      buildAutomationRows(list.automations, activity.summaries).sort(
        (a, b) => Number(failed(b)) - Number(failed(a)),
      ),
    [list.automations, activity.summaries],
  );
  function refresh() {
    list.refresh();
    activity.refresh();
  }
  useLiveRefresh(
    rows.some((row) => row.state === "running"),
    activity.refresh,
  );
  useAutomationRunRecorded(workspaceId, undefined, refresh);
  const loading = list.loading || activity.loading;
  const error = list.error || activity.error;
  const failures = rows.filter(failed);
  const [onlyFailed, filter] = useState(false);
  return {
    rows,
    failures,
    onlyFailed,
    filter,
    workspaceId,
    loading,
    error,
    count: loading || error ? null : failures.length,
    retry: refresh,
  };
}

function RunRow({ row }: { row: AutomationRow }) {
  const { t } = useTranslation();
  const { automation, lastRun } = row;
  const Icon = failed(row) ? IconAlertCircle : IconClock;
  const Marker = lastRun?.status === "succeeded" ? IconCircleCheck : Icon;
  return (
    <Link
      href={"/automations/" + automation.id}
      className="flex min-h-11 items-center gap-2 border-t py-2 text-sm hover:underline"
    >
      <Marker
        aria-hidden
        className={
          failed(row) ? "size-4 shrink-0 text-destructive" : "size-4 shrink-0 text-muted-foreground"
        }
      />
      <span className="min-w-0 flex-1 truncate font-medium">{automation.name}</span>
      <span className="max-w-[45%] text-right text-xs text-muted-foreground">
        {lastRun ? t(statusLabelKey(lastRun.status)) : t("automations:noRunsYet")}
      </span>
    </Link>
  );
}

export function TodayAutomations({ data }: { data: ReturnType<typeof useTodayAutomations> }) {
  const { t } = useTranslation();
  const { error, loading, rows, onlyFailed, failures, workspaceId } = data;
  const count = onlyFailed ? failures.length : rows.length;
  const empty = !loading && !error && !rows.length;
  return (
    <TodayGroup
      id="automations"
      title={t("automations:automations")}
      count={error || loading ? null : count}
    >
      <AutomationResults data={data} empty={empty} />
      <Link
        className="inline-flex min-h-11 items-center gap-1 text-sm font-medium hover:underline"
        href={empty ? workspaceSettingsHref(workspaceId, "automations") : "/automations"}
      >
        {empty ? t("automations:setUpAnAutomation") : t("automations:openAutomations")}
        <IconArrowUpRight aria-hidden className="size-4" />
      </Link>
    </TodayGroup>
  );
}

function AutomationResults({
  data,
  empty,
}: {
  data: ReturnType<typeof useTodayAutomations>;
  empty: boolean;
}) {
  const { t } = useTranslation();
  const { error, loading, rows, failures, onlyFailed, filter, retry } = data;
  const visible = onlyFailed ? failures : rows;
  return (
    <>
      {error ? (
        <div role="alert">
          {t("automations:failedToLoadAutomationActivity")}{" "}
          <button className="min-h-11 cursor-pointer underline" onClick={retry}>
            {t("today:retry")}
          </button>
        </div>
      ) : null}
      {loading && !rows.length && <TodayEmptyLine>{t("common:loading")}</TodayEmptyLine>}
      {onlyFailed && (
        <button
          type="button"
          onClick={() => filter(false)}
          className="min-h-11 cursor-pointer text-sm underline"
        >
          {t("today:showAll")}
        </button>
      )}
      {!error &&
        visible
          .slice(0, onlyFailed ? undefined : 5)
          .map((row) => <RunRow key={row.automation.id} row={row} />)}
      {empty && <TodayEmptyLine>{t("automations:noAutomationsYet")}</TodayEmptyLine>}
      {onlyFailed && !empty && !loading && !error && !failures.length && (
        <TodayEmptyLine>{t("today:noFailures")}</TodayEmptyLine>
      )}
    </>
  );
}
