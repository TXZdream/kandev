import { useState } from "react";
import { useTranslation } from "react-i18next";
import { IconServer, IconPlus, IconRefresh } from "@tabler/icons-react";
import { Button } from "@kandev/ui/button";
import { Select, SelectTrigger, SelectContent, SelectItem, SelectValue } from "@kandev/ui/select";
import { Input } from "@kandev/ui/input";
import { Badge } from "@kandev/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@kandev/ui/dialog";
import Link from "@/components/routing/app-link";
import { useAppStore } from "@/components/state-provider";
import { useIsAdmin } from "@/hooks/domains/auth/use-is-admin";
import {
  useWorkerManagement,
  type WorkerControls,
  type Machine,
} from "@/hooks/domains/settings/use-worker-management";
import { PluginExecutorProfileDialog } from "./plugin-executor-profile-dialog";
import { useRefreshProfiles } from "@/hooks/domains/settings/use-refresh-executor-profiles";
import { executorProfileSettingsPath } from "@/lib/settings/executor-settings-routes";

const panel = "min-w-0 space-y-3 rounded-xl border p-4";
const row = "flex flex-wrap items-center gap-2";
function CopyBox({ value }: { value: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-2">
      <textarea
        aria-label={t("executors:workerCommand")}
        readOnly
        rows={5}
        value={value}
        onFocus={(e) => e.target.select()}
        className="w-full break-all rounded-md bg-muted p-3 font-mono text-xs"
      />
      <Button
        variant="outline"
        onClick={() =>
          void navigator.clipboard
            ?.writeText(value)
            .then(() => setCopied(true))
            .catch(() => setCopied(false))
        }
      >
        {copied ? t("executors:workerCopied") : t("common:copy")}
      </Button>
    </div>
  );
}
const platforms = ["Linux", "WSL2"];
const installDependencies = "sudo apt install git curl bubblewrap";
function Guide() {
  const { t } = useTranslation();
  const [wsl, setWsl] = useState(false);
  return (
    <details className={panel}>
      <summary className="cursor-pointer font-medium">{t("executors:workerGuide")}</summary>
      <div className={row}>
        {platforms.map((label, i) => (
          <Button
            key={label}
            aria-pressed={wsl === !!i}
            variant={wsl === !!i ? "secondary" : "outline"}
            onClick={() => setWsl(!!i)}
          >
            {label}
          </Button>
        ))}
      </div>
      {wsl && <p>{t("executors:workerWsl")}</p>}
      <p>{t("executors:workerPrereq")}</p>
      <code className="block break-words rounded bg-muted p-2">{installDependencies}</code>
      <p>{t("executors:workerSteps")}</p>
      <p>{t("executors:workerFiles")}</p>
    </details>
  );
}
function Pair({ controls }: { controls: WorkerControls }) {
  const { t } = useTranslation();
  const { data, run, busy } = controls;
  const p = data?.pending;
  if (!p) return null;
  return (
    <section className={panel}>
      <h2 className="font-semibold">{t("executors:workerPair")}</h2>
      <p>{t("executors:workerUntil", { time: new Date(p.expires * 1000).toLocaleTimeString() })}</p>
      <CopyBox key={p.id} value={data.command ?? ""} />
      <div role="status">
        {p.fingerprint ? (
          <>
            <strong>{p.name}</strong>
            <p>{t("executors:workerCompare")}</p>
            <code className="block break-all rounded bg-muted p-2">{p.fingerprint}</code>
          </>
        ) : (
          t("executors:workerWaiting")
        )}
      </div>
      <div className={row}>
        {p.fingerprint && (
          <Button
            disabled={busy}
            onClick={() => void run("approve", { id: p.id, fingerprint: p.fingerprint })}
          >
            {t("executors:workerApprove")}
          </Button>
        )}
        <Button variant="outline" disabled={busy} onClick={() => void run("cancel", { id: p.id })}>
          {t("common:cancel")}
        </Button>
      </div>
    </section>
  );
}

type DeviceProps = { device: Machine; controls: WorkerControls };
function Cleanup({ device, controls }: DeviceProps) {
  const { t } = useTranslation();
  const [challenge, setChallenge] = useState("");
  const [receipt, setReceipt] = useState("");
  const id = device.id;
  return (
    <div className="space-y-2">
      <p>{t("executors:workerCleanup")}</p>
      <Button
        variant="outline"
        disabled={controls.busy}
        onClick={async () =>
          setChallenge((await controls.run("challenge", { id }))?.challenge ?? "")
        }
      >
        {t("executors:workerChallenge")}
      </Button>
      {challenge && (
        <>
          <CopyBox key={challenge} value={challenge} />
          <Input
            aria-label={t("executors:workerReceipt")}
            placeholder={t("executors:workerReceipt")}
            value={receipt}
            onChange={(e) => setReceipt(e.target.value)}
          />
          <Button
            disabled={controls.busy || !receipt}
            onClick={() => void controls.run("confirm", { id, receipt })}
          >
            {t("common:save")}
          </Button>
        </>
      )}
    </div>
  );
}
function DeviceActions({ device, controls }: DeviceProps) {
  const { t } = useTranslation();
  const { id, profile, name, linked } = device;
  const [action, setAction] = useState("");
  const [draft, setDraft] = useState(name);
  const { run, busy } = controls;
  if (device.state === "revoked")
    return device.busy ? <Cleanup device={device} controls={controls} /> : null;
  return (
    <div className={row}>
      {profile && (
        <>
          <Button
            variant="outline"
            onClick={() => {
              setDraft(name);
              setAction("rename");
            }}
          >
            {t("executors:workerRename")}
          </Button>
          <Link className="underline" href={executorProfileSettingsPath(profile)}>
            {t("executors:workerProfile")}
          </Link>
        </>
      )}{" "}
      {!profile && linked && <span>{t("executors:workerRemoved")}</span>}{" "}
      {!profile && !linked && (
        <Button disabled={busy} onClick={() => void run("retry", { id })}>
          {t("executors:workerRetry")}
        </Button>
      )}
      <Button variant="ghost" className="text-destructive" onClick={() => setAction("revoke")}>
        {t("executors:workerRevoke")}
      </Button>
      <Dialog
        open={!!action}
        onOpenChange={(open) => {
          if (!open) setAction("");
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="break-all">{name}</DialogTitle>
            <DialogDescription>
              {action === "rename" ? t("executors:workerRename") : t("executors:workerImpact")}
            </DialogDescription>
          </DialogHeader>
          {action === "rename" && (
            <Input
              aria-label={t("executors:name")}
              value={draft}
              maxLength={42}
              onChange={(e) => setDraft(e.target.value)}
            />
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setAction("")}>
              {t("common:cancel")}
            </Button>
            <Button
              variant={action === "rename" ? "default" : "destructive"}
              disabled={busy || !draft.trim()}
              onClick={async () => {
                if (await run(action, { id, name: draft })) setAction("");
              }}
            >
              {action === "rename" ? t("common:save") : t("executors:workerRevoke")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Device({ device: d, controls }: DeviceProps) {
  const { t } = useTranslation();
  const status = {
    online: t("executors:workerOnline"),
    offline: t("executors:workerOffline"),
    busy: t("executors:workerBusy"),
    revoked: t("executors:workerRevoked"),
  };
  return (
    <article className={panel}>
      <div className={row}>
        <IconServer size={18} />
        <h3 className="break-all font-semibold">{d.name}</h3>
        <Badge variant={d.state === "online" ? "default" : "secondary"}>{status[d.state]}</Badge>
        {d.profile && controls.data?.gitlabProfile === d.profile && (
          <Badge variant="outline">GitLab</Badge>
        )}
      </div>
      <p className="text-muted-foreground">
        {t("executors:workerSeen")} {d.last ? new Date(d.last * 1000).toLocaleString() : "…"} ·{" "}
        {d.version} · {d.tools || t("executors:workerNoTools")}
      </p>
      <details>
        <summary className="cursor-pointer py-2">{t("executors:workerProfile")}</summary>
        <code className="break-all">{d.id}</code>
        <p>{t("executors:workerFiles")}</p>
      </details>
      <DeviceActions device={d} controls={controls} />
    </article>
  );
}

function External() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const executor = useAppStore((s) =>
    s.executors.items.find((e) => e.provider?.identity === "plugin:kandev-plugin-worker:worker"),
  );
  const refresh = useRefreshProfiles(executor?.id ?? "");
  return (
    <div className={panel}>
      <p>{t("executors:workerExternal")}</p>
      {executor && (
        <>
          <Button variant="outline" onClick={() => setOpen(true)}>
            {t("executors:workerManual")}
          </Button>
          <PluginExecutorProfileDialog
            open={open}
            onOpenChange={setOpen}
            executorId={executor.id}
            provider={executor.provider}
            onSaved={() => void refresh()}
          />
        </>
      )}
    </div>
  );
}

function Inventory({ workspace }: { workspace: string }) {
  const { t } = useTranslation();
  const controls = useWorkerManagement(workspace);
  const { data, run, busy } = controls;
  const mode = data?.mode;
  return (
    <>
      <div className={row}>
        {mode === "available" && (
          <Button disabled={busy} onClick={() => void run("setup")}>
            {t("executors:workerEnable")}
          </Button>
        )}
        {mode === "ready" && !data?.pending && (
          <Button disabled={busy} onClick={() => void run("invite")}>
            <IconPlus size={16} />
            {t("executors:workerAdd")}
          </Button>
        )}
        <Button variant="outline" disabled={busy} onClick={() => void run()}>
          <IconRefresh size={16} />
          {t("executors:workerRefresh")}
        </Button>
      </div>
      <div role="status">
        <Readiness controls={controls} />
      </div>
      {mode === "external" && <External />}
      {mode === "ready" && (
        <>
          <Pair controls={controls} />
          {!data?.pending && !data?.devices?.length && (
            <p className={panel}>{t("executors:workerEmpty")}</p>
          )}
          {data?.devices?.map((device) => (
            <Device key={device.id} device={device} controls={controls} />
          ))}
          <p>
            {t("executors:workerSelect")}{" "}
            <Link
              className="underline"
              href={
                "/settings/workspaces/" + encodeURIComponent(workspace) + "/integrations/gitlab"
              }
            >
              GitLab
            </Link>
          </p>
        </>
      )}
    </>
  );
}
export function WorkersSettings() {
  const { t } = useTranslation();
  const admin = useIsAdmin();
  const account = useAppStore((s) => s.auth.user?.id);
  const enabled = useAppStore((s) => s.auth.mode === "enabled");
  const items = useAppStore((s) => s.workspaces.items);
  const active = useAppStore((s) => s.workspaces.activeId);
  const [choice, setChoice] = useState<{ active: typeof active; id: string }>();
  const selected = choice && choice.active === active ? choice.id : active;
  const workspace = items.find((w) => w.id === selected) ?? items[0];
  return (
    <div className="max-w-3xl space-y-4 pb-[calc(1rem+env(safe-area-inset-bottom))] text-sm [overflow-wrap:anywhere] pointer-coarse:[&_button]:min-h-11">
      <h1 className="text-2xl font-bold">{t("executors:workerTitle")}</h1>
      <p className="text-muted-foreground">{t("executors:workerIntro")}</p>
      {admin && workspace && (
        <Select value={workspace.id} onValueChange={(id) => setChoice({ active, id })}>
          <SelectTrigger aria-label={t("common:workspace")} className="w-full sm:max-w-sm">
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
      )}
      <Guide />
      {!enabled && <p>{t("executors:workerAuth")}</p>}{" "}
      {enabled && admin && workspace && (
        <Inventory key={workspace.id + account} workspace={workspace.id} />
      )}{" "}
      {enabled && (!admin || !workspace) && <p>{t("executors:workerPrivate")}</p>}
    </div>
  );
}

function Readiness({ controls }: { controls: WorkerControls }) {
  const { t } = useTranslation();
  const { error, busy, data } = controls;
  const mode = data?.mode;
  if (error)
    return error === "private" ? t("executors:workerPrivate") : t("executors:workerFailed");
  if (busy || !mode) return t("common:loading");
  const reason = {
    authentication: t("executors:workerAuth"),
    blocked: t("executors:workerBlocked"),
    artifacts: t("executors:workerUnsupported"),
    unsupported: t("executors:workerUnsupported"),
    https: t("executors:workerHttps"),
    available: t("executors:workerSetup"),
    ready: "",
    external: "",
  };
  return reason[mode];
}
