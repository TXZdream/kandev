import { useTranslation } from "react-i18next";
import Link from "@/components/routing/app-link";
import { Button } from "@kandev/ui/button";
import { Select, SelectTrigger, SelectContent, SelectItem, SelectValue } from "@kandev/ui/select";
import type { useWorkerConnection } from "@/hooks/domains/gitlab/use-worker-connection";
export function WorkerConnection({ worker }: { worker: ReturnType<typeof useWorkerConnection> }) {
  const { t } = useTranslation();
  const { profile, profiles, result, busy } = worker;
  const error = () => {
    switch (result?.error) {
      case "worker_offline":
        return t("gitlab:workerOffline");
      case "worker_revoked":
        return t("gitlab:workerRevoked");
      case "worker_incompatible":
        return t("gitlab:workerIncompatible");
      case "gitlab_auth_failed":
        return t("gitlab:workerAuth");
      default:
        return t("gitlab:workerFailed");
    }
  };
  return (
    <div className="space-y-2" data-testid="gitlab-worker-policy">
      <p className="text-xs text-muted-foreground">{t("gitlab:workerPrivacy")}</p>
      <Link href="/settings/workers" className="inline-block text-sm underline">
        {t("executors:workerTitle")}
      </Link>
      <Select value={profile} onValueChange={worker.select}>
        <SelectTrigger
          aria-label={t("gitlab:workerMethod")}
          className="w-full cursor-pointer sm:max-w-md"
        >
          <SelectValue placeholder={t("gitlab:workerSelect")} />
        </SelectTrigger>
        <SelectContent>
          {profiles.map((p) => (
            <SelectItem key={p.id} value={p.id}>
              {p.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {!profiles.length && <p className="text-sm">{t("gitlab:workerSetup")}</p>}
      <Button
        type="button"
        disabled={busy || !profile}
        variant="outline"
        data-testid="gitlab-worker-test"
        onClick={() => void worker.probe()}
      >
        {t("gitlab:workerTest")}
      </Button>
      <div role="status" className="break-words text-sm">
        {busy && t("gitlab:workerTesting")}
        {result?.ok && (
          <>
            <div>
              {result.host} · {result.username}
            </div>
            <div>
              {result.can_push ? t("gitlab:workerPush") : t("gitlab:workerRead")}{" "}
              {result.can_create_mr && t("gitlab:workerMR")}
            </div>
          </>
        )}
        {result && !result.ok && error()}
      </div>
    </div>
  );
}
