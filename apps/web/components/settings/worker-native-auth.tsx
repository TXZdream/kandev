import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@kandev/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@kandev/ui/dialog";
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerDescription,
} from "@kandev/ui/drawer";
import { useResponsiveBreakpoint } from "@/hooks/use-responsive-breakpoint";
import { useAppStore } from "@/components/state-provider";
import type { ExecutorProfile } from "@/lib/types/http";
import type { usePluginExecutorCredentials } from "./plugin-executor-credentials";
import { useWorkerNativeAuth } from "@/hooks/domains/settings/use-worker-native-auth";
import { copyToClipboard } from "@/lib/utils/copy-to-clipboard";
import Link from "@/components/routing/app-link";

const tools = { agy: "Antigravity", codex: "Codex", claude: "Claude Code", gemini: "Gemini CLI" };
type Controls = ReturnType<typeof useWorkerNativeAuth>;
function useStatus(state: string) {
  const { t } = useTranslation();
  const labels: Record<string, string> = {
    checking: t("executors:checking"),
    missing: t("common:notInstalled"),
    signed_out: t("executors:nativeSignedOut"),
    ready: t("executors:nativeReady"),
    waiting: t("executors:nativePending"),
    device: t("executors:nativePending"),
    invalid: t("executors:nativeInvalid"),
    expired: t("executors:nativeExpired"),
    offline: t("executors:workerOffline"),
    busy: t("executors:workerBusy"),
    upgrade: t("executors:nativeUpgrade"),
    unsupported: t("executors:nativeUpgrade"),
  };
  return labels[state] ?? t("executors:workerFailed");
}

function LoginCommand({ attempt }: { attempt: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const command = "~/.local/bin/kandev-worker login --attempt " + attempt;
  return (
    <div className="space-y-2">
      <textarea
        rows={4}
        readOnly
        aria-label={t("executors:workerCommand")}
        value={command}
        onFocus={(e) => e.target.select()}
        className="w-full break-all rounded-md bg-muted p-3 font-mono text-xs"
      />
      <Button variant="outline" onClick={async () => setCopied(await copyToClipboard(command))}>
        {copied ? t("executors:workerCopied") : t("common:copy")}
      </Button>
    </div>
  );
}

function ActionDialog({
  name,
  controls,
  logout,
  close,
}: {
  name: string;
  controls: Controls;
  logout: boolean;
  close: () => void;
}) {
  const { t } = useTranslation();
  const { isMobile } = useResponsiveBreakpoint();
  const { value, run, busy } = controls;
  const title = logout ? t("account:signOut") : t("agents:signInToAgent", { name });
  const device = value.state === "device";
  const help = device ? t("executors:nativePending") : t("executors:nativeInstructions");
  const description = logout ? t("executors:nativeConfirm") : help;
  const body = <AuthorizationBody value={value} logout={logout} />;
  const actions = (
    <div className="flex flex-wrap justify-end gap-2 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] pointer-coarse:[&_button]:min-h-11">
      <Button
        disabled={busy}
        variant="outline"
        onClick={() => {
          if (!logout) void run("cancel", value.attempt);
          close();
        }}
      >
        {t("common:cancel")}
      </Button>
      {logout ? (
        <Button
          variant="destructive"
          disabled={busy}
          onClick={() => {
            void run("logout", value.generation);
            close();
          }}
        >
          {t("account:signOut")}
        </Button>
      ) : (
        <Button disabled={busy} onClick={() => void run("status")}>
          {t("executors:workerRefresh")}
        </Button>
      )}
    </div>
  );
  if (isMobile)
    return (
      <Drawer
        open
        onOpenChange={(open) => {
          if (!open) close();
        }}
      >
        <DrawerContent className="max-h-[90dvh]">
          <DrawerHeader>
            <DrawerTitle>{title}</DrawerTitle>
            <DrawerDescription>{description}</DrawerDescription>
          </DrawerHeader>
          {body}
          {actions}
        </DrawerContent>
      </Drawer>
    );
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {body}
        {actions}
      </DialogContent>
    </Dialog>
  );
}

export function RuntimeRow({
  compact,
  workspace,
  id,
  agent,
}: {
  workspace: string;
  id: string;
  compact?: boolean;
  agent: keyof typeof tools;
}) {
  const { t } = useTranslation();
  const controls = useWorkerNativeAuth(workspace, id, agent);
  const { value, run, busy } = controls;
  const [dialog, setDialog] = useState("");
  const label = useStatus(value.state);
  const waiting = value.state === "waiting" || value.state === "device";
  const canLogin = ["signed_out", "ready", "invalid", "expired", "failed", "stale"].includes(
    value.state,
  );
  const open = (dialog === "login" && waiting) || (dialog === "logout" && !!value.generation);
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 py-1">
      <div>
        {!compact && <div className="font-medium">{tools[agent]}</div>}
        <div role="status" className="text-sm text-muted-foreground">
          {label}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {(waiting || canLogin) && (
          <Button
            disabled={busy}
            variant="outline"
            onClick={() => {
              setDialog("login");
              if (!waiting) void run(agent === "codex" ? "device" : "login");
            }}
          >
            {value.generation ? t("executors:nativeAgain") : t("agents:signIn")}
          </Button>
        )}
        {value.generation && (
          <Button disabled={busy} variant="outline" onClick={() => setDialog("logout")}>
            {t("account:signOut")}
          </Button>
        )}
        <Button
          disabled={busy || value.state === "checking"}
          variant="ghost"
          onClick={() => void run("status")}
        >
          {t("executors:workerRefresh")}
        </Button>
      </div>
      {open && (
        <ActionDialog
          name={tools[agent]}
          controls={controls}
          logout={dialog === "logout"}
          close={() => setDialog("")}
        />
      )}
    </div>
  );
}
export function WorkerNativeAuth({
  profile,
  credentials,
}: {
  profile: ExecutorProfile;
  credentials: ReturnType<typeof usePluginExecutorCredentials>;
}) {
  const { t } = useTranslation();
  const workspace = useAppStore((s) => s.workspaces.activeId ?? s.workspaces.items[0]?.id);
  const user = useAppStore((s) => s.auth.user?.id);
  const native = credentials.form.authMode === "executor";
  const saved = credentials.baseline.authMode === "executor";
  return (
    <section
      className="mb-5 space-y-3 rounded-xl border p-4 text-sm pointer-coarse:[&_button]:min-h-11"
      data-testid="worker-native-auth"
    >
      <h2 className="font-semibold">
        {t("executors:authenticationMode")} · {profile.name}
      </h2>
      <div
        role="group"
        aria-label={t("executors:authenticationMode")}
        className="grid gap-2 sm:grid-cols-2"
      >
        <Button
          aria-pressed={native}
          variant={native ? "default" : "outline"}
          onClick={() => credentials.setAuthMode("executor")}
        >
          {t("executors:nativeTitle")}
        </Button>
        <Button
          aria-pressed={!native}
          variant={native ? "outline" : "default"}
          onClick={() => credentials.setAuthMode("managed")}
        >
          {t("executors:authModeManaged")}
        </Button>
      </div>
      <p className="text-muted-foreground">{t("executors:nativeTrust")}</p>
      {native && !saved && <p role="status">{t("executors:nativeSave")}</p>}
      {native && saved && workspace && (
        <div className="divide-y">
          {(Object.keys(tools) as (keyof typeof tools)[]).map((agent) => (
            <RuntimeRow
              key={workspace + user + profile.id + agent}
              workspace={workspace}
              agent={agent}
              id={profile.id}
            />
          ))}
        </div>
      )}
      <Link className="inline-block underline" href="/settings/workers">
        {t("executors:workerTitle")}
      </Link>
    </section>
  );
}

function AuthorizationBody({ value, logout }: { value: Controls["value"]; logout: boolean }) {
  const { t } = useTranslation();
  const device = value.state === "device";
  return (
    <div className="min-h-0 space-y-3 overflow-y-auto px-4 pb-4">
      {device && value.code && (
        <>
          <a
            className="underline"
            target="_blank"
            rel="noreferrer"
            href="https://auth.openai.com/codex/device"
          >
            https://auth.openai.com/codex/device
          </a>
          <p className="font-mono text-lg">{value.code}</p>
        </>
      )}
      {!device && !logout && value.attempt && (
        <LoginCommand key={value.attempt} attempt={value.attempt} />
      )}
      {!device && value.expires && (
        <p className="text-xs text-muted-foreground">
          {t("executors:workerUntil", {
            time: new Date(value.expires * 1000).toLocaleTimeString(),
          })}
        </p>
      )}
    </div>
  );
}
