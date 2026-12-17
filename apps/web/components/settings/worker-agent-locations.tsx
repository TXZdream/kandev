import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@kandev/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@kandev/ui/select";
import { useAppStore, useAppStoreApi } from "@/components/state-provider";
import Link from "@/components/routing/app-link";
import { executorProfileSettingsPath } from "@/lib/settings/executor-settings-routes";
import { listAgents } from "@/lib/api";
import { useWorkerManagement, type Machine } from "@/hooks/domains/settings/use-worker-management";
import { RuntimeRow } from "./worker-native-auth";

const toolKeys = new Map([
  ["codex-acp", "codex"],
  ["claude-acp", "claude"],
  ["antigravity-acp", "agy"],
  ["gemini", "gemini"],
] as const);
type Location = { device: Machine; workspace: string; retry: () => void };
function groupLocations(devices: Machine[], workspace: string, retry: (id: string) => void) {
  const groups = new Map<string, Location[]>();
  for (const device of devices) {
    if (!device.profile || !device.linked || device.state === "revoked") continue;
    for (const agent of device.agents ?? []) {
      const rows = groups.get(agent) ?? [];
      rows.push({ device, workspace, retry: () => retry(device.id) });
      groups.set(agent, rows);
    }
  }
  return groups;
}

function useRefreshCatalog(signature: string) {
  const store = useAppStoreApi();
  useEffect(() => {
    if (!signature) return;
    let alive = true;
    const version = store.getState().agentProfiles.version;
    void listAgents({ cache: "no-store" })
      .then(({ agents }) => {
        if (alive) store.getState().applyAgentListSnapshot(agents, version);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [signature, store]);
}

function useSelectedWorkspace(allowed: boolean) {
  const items = useAppStore((s) => s.workspaces.items);
  const active = useAppStore((s) => s.workspaces.activeId);
  const [choice, setChoice] = useState<{ active: typeof active; id: string }>();
  const selected = choice && choice.active === active ? choice.id : active;
  const workspace = allowed ? (items.find((w) => w.id === selected) ?? items[0])?.id : "";
  return { items, workspace, active, setChoice };
}

export function useWorkerLocations(canManage: boolean) {
  const { t } = useTranslation();
  const account = useAppStore((s) => (s.auth.mode === "enabled" ? s.auth.user?.id : undefined));
  const { items, workspace, active, setChoice } = useSelectedWorkspace(canManage && !!account);
  const { run, data, error, busy } = useWorkerManagement(workspace ?? "");
  const groups = useMemo(
    () =>
      groupLocations(data?.devices ?? [], workspace ?? "", (id) => void run("profiles", { id })),
    [workspace, data, run],
  );
  useRefreshCatalog(
    data?.devices?.length
      ? JSON.stringify([
          workspace,
          account,
          data.devices.map((d) => [d.profile, d.state, d.agents, d.failed]),
        ])
      : "",
  );
  const toolbar = workspace && (
    <div className="flex flex-wrap items-center gap-2 pointer-coarse:[&_button]:min-h-11">
      <Select value={workspace} onValueChange={(id) => setChoice({ active, id })}>
        <SelectTrigger
          aria-label={t("common:workspace")}
          className="min-w-0 max-w-full sm:max-w-xs"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map((w) => (
            <SelectItem key={w.id} value={w.id}>
              {w.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Link className="underline" href="/settings/workers">
        {t("executors:workerTitle")}
      </Link>
      <Button variant="outline" disabled={busy} onClick={() => void run()}>
        {t("executors:workerRefresh")}
      </Button>
      <span role="status" className="text-sm text-muted-foreground">
        {error && t(error === "private" ? "executors:workerPrivate" : "executors:workerFailed")}
        {!error && !data && t("common:loading")}
      </span>
    </div>
  );
  return { groups, toolbar, refresh: run, account };
}

function DeviceStatus({ row, agent }: { row: Location; agent: string }) {
  const { t } = useTranslation();
  const { device, workspace, retry } = row;
  const tool = toolKeys.get(agent as Parameters<typeof toolKeys.get>[0]);
  if (device.state === "offline") return <span>{t("executors:workerOffline")}</span>;
  if (device.busy) return <span>{t("executors:workerBusy")}</span>;
  if (device.failed?.includes(agent))
    return (
      <Button variant="outline" onClick={retry}>
        {t("executors:workerRetry")}
      </Button>
    );
  if (!device.native) return <span>{t("executors:authModeManaged")}</span>;
  if (!tool) return <span>{t("executors:ownershipUnavailable")}</span>;
  return <RuntimeRow workspace={workspace} id={device.profile!} agent={tool} compact />;
}

export function WorkerAgentLocations({
  agent,
  locations,
}: {
  agent: string;
  locations: ReturnType<typeof useWorkerLocations>;
}) {
  const { t } = useTranslation();
  const rows = locations.groups.get(agent);
  if (!rows?.length) return null;
  return (
    <div className="mx-3 mb-2 divide-y rounded-lg border bg-muted/30 px-3 text-sm pointer-coarse:[&_button]:min-h-11">
      {rows.map((row) => (
        <div
          data-testid={"worker-location-" + agent}
          key={[locations.account, row.workspace, row.device.id, row.device.profile].join("/")}
          className="flex min-w-0 flex-col gap-2 py-3 md:flex-row md:flex-wrap md:items-center md:justify-between"
        >
          <div className="min-w-0 [overflow-wrap:anywhere]">
            <Link
              className="font-medium underline underline-offset-4"
              href={executorProfileSettingsPath(row.device.profile!)}
            >
              {row.device.name}
            </Link>
            <div className="text-xs text-muted-foreground">
              {t("executors:workerTitle")} · {row.device.id.slice(0, 6)}{" "}
              {row.device.state === "online" && t("executors:workerOnline")}
            </div>
          </div>
          <DeviceStatus row={row} agent={agent} />
        </div>
      ))}
    </div>
  );
}
