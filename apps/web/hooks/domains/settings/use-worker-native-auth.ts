import { useTranslation } from "react-i18next";
import { useEffect, useState, useRef, useCallback } from "react";
import { fetchJson } from "@/lib/api/client";

export type NativeState = {
  state: string;
  code?: string;
  attempt?: string;
  generation?: string;
  expires?: number;
};
export function useWorkerNativeAuth(workspace: string, id: string, agent: string) {
  const [value, setValue] = useState<NativeState>({ state: "checking" });
  const [busy, setBusy] = useState(false);
  const seq = useRef(0);
  const run = useCallback(
    async (operation: string, attempt?: string) => {
      if (!workspace || !id || !agent) return;
      const request = ++seq.current;
      if (operation !== "status") setBusy(true);
      try {
        const response = await fetchJson<NativeState>(
          "/api/v1/workspaces/" + encodeURIComponent(workspace) + "/workers/native",
          {
            cache: "no-store",
            init: {
              method: "POST",
              headers: { "X-Kandev-Worker-Admin": "1" },
              body: JSON.stringify({ id, agent, operation, attempt }),
            },
          },
        );
        if (request === seq.current) setValue(response);
      } catch {
        if (request === seq.current) setValue({ state: "failed" });
      } finally {
        if (request === seq.current) setBusy(false);
      }
    },
    [workspace, id, agent],
  );
  useEffect(() => {
    setValue({ state: "checking" });
    void run("status");
    return () => {
      seq.current++;
    };
  }, [run]);
  useEffect(() => {
    if (!["waiting", "device"].includes(value.state) || busy) return;
    const timer = setTimeout(() => void run("status"), 2500);
    return () => clearTimeout(timer);
  }, [run, value, busy]);
  return { value, run, busy };
}

const nativeTools = new Map([
  ["antigravity-acp", "agy"],
  ["agy", "agy"],
  ["gemini", "gemini"],
  ["codex", "codex"],
  ["codex-acp", "codex"],
  ["codex-app-server", "codex"],
  ["claude", "claude"],
  ["claude-acp", "claude"],
]);
export function useNativeReadiness(workspace: string, id: string, name?: string) {
  const { t } = useTranslation();
  const agent = nativeTools.get(name ?? "") ?? "";
  const { value, run } = useWorkerNativeAuth(workspace, id, agent);
  useEffect(() => {
    if (!workspace || !id || !agent) return;
    const timer = setInterval(() => void run("status"), 15000);
    return () => clearInterval(timer);
  }, [workspace, id, agent, run]);
  if (!workspace || !id || !name) return;
  if (!agent || value.state === "missing") return name + " · " + t("common:notInstalled");
  if (value.state === "ready") return;
  if (value.state === "checking") return t("common:loading");
  if (value.state === "upgrade") return t("executors:nativeUpgrade");
  return t("executors:nativeTitle") + " · " + t("agents:signInToAgent", { name });
}
