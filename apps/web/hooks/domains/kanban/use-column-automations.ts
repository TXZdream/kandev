import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "@/lib/toast/sonner";
import {
  listColumnActions,
  startColumnAction,
  type ColumnAction,
} from "@/lib/api/domains/automation-api";
import type { Automation } from "@/lib/types/automation";
import { useAppStore } from "@/components/state-provider";
import { useAutomationRunRecorded } from "@/components/runs/use-automation-run-recorded";

export function columnState(status: string | undefined, busy: number) {
  if (busy)
    return status === "WAITING_FOR_INPUT"
      ? "waiting"
      : status === "triggered"
        ? "starting"
        : "running";
  switch (status?.toLowerCase()) {
    case "failed":
      return "failed";
    case "skipped":
      return "skipped";
    case "cancelled":
      return "cancelled";
    case "completed":
      return "completed";
    case "archived":
      return "archived";
    default:
      return "history";
  }
}
export function eligibleForColumn(a: Automation, step: string) {
  return (
    a.task_mode === "normal_task" &&
    a.workflow_step_id === step &&
    (!a.continuation_policy || a.continuation_policy === "new_task") &&
    (!a.retry_policy?.mode || a.retry_policy.mode === "disabled") &&
    !a.credential_choices?.length
  );
}
export const ColumnMoveContext = createContext<((step: string) => void) | null>(null);
export function useColumnMove() {
  return useContext(ColumnMoveContext);
}

export function useColumnAutomations(workspace: string | null) {
  const { t } = useTranslation();
  const connected = useAppStore((s) => s.connection.status === "connected");
  const definitions = useAppStore((s) =>
    workspace ? s.automations.byWorkspace?.[workspace]?.items : undefined,
  );
  const [items, setItems] = useState<ColumnAction[]>([]);
  const [selected, select] = useState<ColumnAction | null>(null);
  const [uncertain, setUncertain] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const lock = useRef(false);
  const epoch = useRef(0);
  const refresh = useCallback(async () => {
    if (!workspace) return;
    const generation = ++epoch.current;
    try {
      const rows = await listColumnActions(workspace);
      if (epoch.current === generation)
        setItems(
          (rows ?? [])
            .filter((a) => a.trigger)
            .sort((a, b) => a.label.localeCompare(b.label) || a.id.localeCompare(b.id)),
        );
    } catch {
      if (epoch.current === generation) setItems([]);
    }
  }, [workspace]);
  useAutomationRunRecorded(workspace ?? undefined, undefined, refresh);
  useEffect(() => {
    void refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    return () => {
      epoch.current++;
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
    };
  }, [refresh, definitions, connected]);
  const active = items.some((a) => a.busy);
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => {
      if (!document.hidden) void refresh();
    }, 5000);
    return () => clearInterval(timer);
  }, [active, refresh]);
  const moved = useCallback(
    (step: string) => {
      const action = items.find(
        (a) => a.step === step && a.enabled && !a.busy && a.mode === "manual",
      );
      if (action)
        toast.info(t("kanban:columnMoved"), {
          id: "move-" + step,
          action: { label: action.label, onClick: () => select(action) },
        });
      if (items.some((a) => a.step === step)) void refresh();
    },
    [items, refresh, t],
  );
  const start = async () => {
    if (!selected || lock.current) return;
    lock.current = true;
    setPending(true);
    try {
      const result = await startColumnAction(selected);
      if (result.skipped)
        toast.info(t("kanban:columnStatus.skipped"), { description: result.reason });
      else toast.success(t("kanban:columnStatus.starting"));
    } catch (error) {
      if (
        error instanceof Error &&
        /conflict|settings changed|forbidden|not found/i.test(error.message)
      )
        toast.error(t("kanban:columnDisabled"));
      else setUncertain(selected.trigger);
    } finally {
      select(null);
      await refresh();
      setPending(false);
      lock.current = false;
    }
  };
  return {
    items,
    selected,
    select,
    pending,
    start,
    moved,
    uncertain,
    recheck: async () => {
      await refresh();
      setUncertain(null);
    },
  };
}
