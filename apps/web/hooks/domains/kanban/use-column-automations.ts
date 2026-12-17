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
  if (busy) {
    if (status === "WAITING_FOR_INPUT") return "waiting";
    return status === "triggered" ? "starting" : "running";
  }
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

function useBindings(workspace: string | null) {
  const connected = useAppStore((s) => s.connection.status === "connected");
  const definitions = useAppStore((s) =>
    workspace ? s.automations.byWorkspace?.[workspace]?.items : undefined,
  );
  const [items, setItems] = useState<ColumnAction[]>([]);
  const epoch = useRef(0);
  const currentWorkspace = useRef(workspace);
  useEffect(() => {
    currentWorkspace.current = workspace;
    setItems([]);
    return () => {
      currentWorkspace.current = null;
    };
  }, [workspace]);
  const refresh = useCallback(async () => {
    if (!workspace || currentWorkspace.current !== workspace) return;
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
      // Manual actions recheck permissions on click even when a background read fails.
      if (epoch.current === generation)
        setItems((previous) => previous.filter((a) => a.mode === "manual"));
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
  const active = items.some((a) => a.mode === "on_entry" && a.busy);
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => {
      if (!document.hidden) void refresh();
    }, 5000);
    return () => clearInterval(timer);
  }, [active, refresh]);
  return { items, refresh, currentWorkspace };
}

type Phase = "checking" | "ready" | "active" | "error" | "unavailable" | "unknown";
function useColumnCheck(workspace: string | null, refresh: () => Promise<void>) {
  const [selected, setSelected] = useState<ColumnAction | null>(null);
  const [phase, setPhase] = useState<Phase>("checking");
  const generation = useRef(0);
  const close = useCallback(() => {
    generation.current++;
    setSelected(null);
  }, []);
  useEffect(() => {
    close();
    return () => {
      generation.current++;
    };
  }, [workspace, close]);
  const check = useCallback(
    async (action: ColumnAction) => {
      if (!workspace) return;
      const request = ++generation.current;
      setSelected(action);
      setPhase("checking");
      try {
        const rows = await listColumnActions(workspace);
        if (request !== generation.current) return;
        const current = rows?.find(
          (a) =>
            a.trigger === action.trigger &&
            a.id === action.id &&
            a.step === action.step &&
            a.mode === "manual",
        );
        if (
          !current?.enabled ||
          current.version !== action.version ||
          current.name !== action.name ||
          current.label !== action.label
        ) {
          setPhase("unavailable");
          void refresh();
          return;
        }
        setSelected(current);
        setPhase(current.busy ? "active" : "ready");
      } catch {
        if (request === generation.current) setPhase("error");
      }
    },
    [workspace, refresh],
  );
  return { selected, phase, check, close, setPhase, generation };
}

export function useColumnAutomations(workspace: string | null) {
  const { t } = useTranslation();
  const { items, refresh, currentWorkspace } = useBindings(workspace);
  const { selected, phase, check, close, setPhase, generation } = useColumnCheck(
    workspace,
    refresh,
  );
  const [pending, setPending] = useState(false);
  const lock = useRef(false);
  const moved = useCallback(
    (step: string) => {
      const action = items.find((a) => a.step === step && a.enabled && a.mode === "manual");
      if (action)
        toast.info(t("kanban:columnMoved"), {
          id: "move-" + step,
          action: {
            label: action.label,
            onClick: () => {
              if (currentWorkspace.current === workspace && !lock.current) void check(action);
            },
          },
        });
      if (items.some((a) => a.step === step)) void refresh();
    },
    [items, refresh, t, check, currentWorkspace, workspace],
  );
  const start = async () => {
    if (!selected || phase !== "ready" || lock.current) return;
    const request = generation.current;
    lock.current = true;
    setPending(true);
    try {
      const result = await startColumnAction(selected);
      if (request !== generation.current) return;
      close();
      if (result.skipped)
        toast.info(t("kanban:columnStatus.skipped"), { description: result.reason });
      else toast.success(t("kanban:columnStatus.starting"));
    } catch (error) {
      if (request !== generation.current) return;
      if (
        error instanceof Error &&
        /conflict|settings changed|forbidden|not found/i.test(error.message)
      )
        setPhase("unavailable");
      else setPhase("unknown");
    } finally {
      void refresh();
      setPending(false);
      lock.current = false;
    }
  };
  return { items, selected, phase, check, close, pending, start, moved };
}
