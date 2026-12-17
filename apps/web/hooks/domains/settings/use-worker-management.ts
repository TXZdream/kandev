import { useMemo, useCallback, useEffect, useRef, useState } from "react";
import type { Executor } from "@/lib/types/http";
import { useTranslation } from "react-i18next";
import { ApiError, fetchJson } from "@/lib/api/client";
import { useAppStore } from "@/components/state-provider";
import { useNativeReadiness } from "./use-worker-native-auth";
import { listExecutors } from "@/lib/api/domains/settings-api";

export type Machine = {
  id: string;
  name: string;
  state: "online" | "offline" | "busy" | "revoked";
  last: number;
  busy: boolean;
  linked: boolean;
  version: string;
  tools: string;
  agents?: string[];
  native?: boolean;
  failed?: string[];
  profile?: string;
};
type Snapshot = {
  mode:
    | "available"
    | "ready"
    | "external"
    | "blocked"
    | "unsupported"
    | "https"
    | "authentication"
    | "artifacts";
  devices?: Machine[];
  pending?: { id: string; name: string; expires: number; fingerprint: string };
  command?: string;
  challenge?: string;
  gitlabProfile?: string;
};
export function useWorkerManagement(workspace: string) {
  const [snapshot, setSnapshot] = useState<{ workspace: string; data: Snapshot }>();
  const data = snapshot?.workspace === workspace ? snapshot.data : undefined;
  const [error, setError] = useState<"private" | "failed">();
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  const writing = useRef(false);
  const setExecutors = useAppStore((s) => s.setExecutors);
  const run = useCallback(
    async (action = "", body: Record<string, string> = {}) => {
      if (writing.current || !workspace) return;
      const seq = ++generation.current;
      writing.current = !!action;
      setBusy(!!action);
      try {
        const snapshot = await fetchJson<Snapshot>(
          "/api/v1/workspaces/" +
            encodeURIComponent(workspace) +
            "/workers" +
            (action ? "/" + action : ""),
          {
            cache: "no-store",
            init: action
              ? {
                  method: "POST",
                  headers: { "Content-Type": "application/json", "X-Kandev-Worker-Admin": "1" },
                  body: JSON.stringify(body),
                }
              : undefined,
          },
        );
        if (seq !== generation.current) return;
        setSnapshot({ workspace, data: snapshot });
        setError(undefined);
        if (["setup", "approve", "retry", "rename", "revoke"].includes(action)) {
          const catalog = await listExecutors({ cache: "no-store" });
          if (seq === generation.current) setExecutors(catalog.executors);
        }
        return snapshot;
      } catch (e) {
        if (seq !== generation.current) return;
        setSnapshot(undefined);
        setError(e instanceof ApiError && e.status === 403 ? "private" : "failed");
      } finally {
        if (seq === generation.current) {
          writing.current = false;
          setBusy(false);
        }
      }
    },
    [workspace, setExecutors],
  );
  useEffect(() => {
    void run();
    return () => {
      generation.current++;
      writing.current = false;
    };
  }, [run]);
  const interval = data?.pending ? 2000 : 15000;
  useEffect(() => {
    if (data?.mode !== "ready") return;
    const timer = setInterval(() => void run(), interval);
    return () => clearInterval(timer);
  }, [run, interval, data?.mode]);
  return { data, run, busy, error };
}
export type WorkerControls = ReturnType<typeof useWorkerManagement>;

function workerSelection(executors: Executor[], profile: string | null | undefined) {
  const selected = executors
    .find(
      (e) =>
        e.provider?.identity === "plugin:kandev-plugin-worker:worker" &&
        e.profiles?.some((p) => p.id === profile),
    )
    ?.profiles?.find((p) => p.id === profile);
  if (!selected?.id.split("-")[2]?.startsWith("5")) return;
  return { nativeId: selected.config?.auth_mode === "executor" ? selected.id : "" };
}

export function useWorkerAvailability(
  workspace: string | null | undefined,
  profile: string | null | undefined,
  executors: Executor[],
  agent?: { agent_name?: string },
) {
  const { t } = useTranslation();
  const selected = workerSelection(executors, profile);
  const key = selected && workspace ? workspace : "";
  const { data, error } = useWorkerManagement(key);
  const device = selectedDevice(data, profile);
  const native = selected ? selected.nativeId : "";
  const readiness = useNativeReadiness(
    key,
    device?.state === "online" ? native : "",
    agent?.agent_name,
  );
  const agents = useSupportedAgents(device, native);
  if (!key) return {};
  if (error) return { agents, reason: t("executors:workerFailed") };
  if (!data) return { agents, reason: t("common:loading") };
  if (!device) return { agents, reason: t("executors:workerPrivate") };
  if (device.busy) return { agents, reason: t("executors:workerBusy") };
  if (device.state !== "online") return { agents, reason: t("gitlab:workerOffline") };
  return { agents, reason: readiness };
}

function useSupportedAgents(device: Machine | undefined, native: string) {
  return useMemo(
    () => device?.agents?.filter((id) => !native || id !== "opencode-acp") ?? [],
    [device?.agents, native],
  );
}

function selectedDevice(data: Snapshot | undefined, profile: string | null | undefined) {
  return data?.devices?.find((d) => d.profile === profile);
}
