import { linkToTask } from "@/lib/links";
import { createContext, useContext, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { IconPlayerPlay, IconBolt } from "@tabler/icons-react";
import { Button } from "@kandev/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@kandev/ui/dialog";
import { useAppStore } from "@/components/state-provider";
import { useRouter } from "@/lib/routing/client-router";
import { runHref, detailTabHref } from "@/components/runs/runs-view";
import {
  columnState,
  useColumnAutomations,
  ColumnMoveContext,
} from "@/hooks/domains/kanban/use-column-automations";
import type { Task, WorkflowStep } from "../kanban-card";

const Actions = createContext<ReturnType<typeof useColumnAutomations> | null>(null);
export function ColumnProvider({
  children,
  workspace,
}: {
  children: ReactNode;
  workspace: string | null;
}) {
  const state = useColumnAutomations(workspace);
  const { t } = useTranslation();
  const { selected, close, phase, pending } = state;
  const stepName = useAppStore((s) =>
    selected
      ? Object.values(s.kanbanMulti.snapshots)
          .flatMap((v) => v.steps)
          .find((step) => step.id === selected.step)?.title
      : undefined,
  );
  return (
    <Actions.Provider value={state}>
      <ColumnMoveContext.Provider value={state.moved}>
        {children}
        <Dialog
          open={!!selected}
          onOpenChange={(open) => {
            if (!open && !pending) close();
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle className="[overflow-wrap:anywhere]">
                {stepName && stepName + " · "}
                {selected?.label}
              </DialogTitle>
              <DialogDescription className="[overflow-wrap:anywhere]">
                <span aria-live="polite">
                  {phase === "ready" ? (
                    <>
                      {selected?.name} · {t("kanban:columnConfirm")}
                    </>
                  ) : (
                    t(messages[phase])
                  )}
                </span>
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" disabled={pending} onClick={() => close()}>
                {t("common:cancel")}
              </Button>
              <DialogAction state={state} />
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </ColumnMoveContext.Provider>
    </Actions.Provider>
  );
}

export function ColumnActions({ step, tasks }: { step: WorkflowStep; tasks: Task[] }) {
  const actions = useContext(Actions);
  if (!actions) return null;
  return (
    <>
      {actions.items
        .filter((a) => a.step === step.id)
        .map((a) => (
          <ActionRow
            key={a.trigger}
            action={a}
            title={tasks.find((task) => task.id === a.task)?.title}
            state={actions}
          />
        ))}
    </>
  );
}
type BoardActions = ReturnType<typeof useColumnAutomations>;
const messages = {
  checking: "kanban:columnChecking",
  active: "kanban:columnActive",
  error: "kanban:columnCheckFailed",
  unknown: "kanban:columnUnknown",
  unavailable: "kanban:columnDisabled",
} as const;
function DialogAction({ state }: { state: BoardActions }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { selected: a, phase, pending } = state;
  if (!a) return null;
  if (phase === "ready")
    return (
      <Button
        data-testid="confirm-column-action"
        disabled={pending}
        className="h-auto whitespace-normal [overflow-wrap:anywhere]"
        onClick={() => void state.start()}
      >
        {pending ? t("kanban:columnStatus.starting") : a.label}
      </Button>
    );
  if (phase === "error" || phase === "unknown")
    return <Button onClick={() => void state.check(a)}>{t("kanban:columnRetry")}</Button>;
  if (phase !== "active") return null;
  const history = a.run ? runHref(a.id, a.run) : detailTabHref(a.id, "activity");
  const href = a.task ? linkToTask(a.task) : history;
  return (
    <Button
      data-testid="open-column-work"
      onClick={() => {
        state.close();
        router.push(href);
      }}
    >
      {a.task ? t("kanban:columnOpenTask") : t("kanban:columnStatus.history")}
    </Button>
  );
}
function ActionRow({
  action: a,
  title,
  state,
}: {
  action: BoardActions["items"][number];
  title?: string;
  state: BoardActions;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const history = () => router.push(a.run ? runHref(a.id, a.run) : detailTabHref(a.id, "activity"));
  const auto = a.mode === "on_entry";

  return (
    <div
      data-testid={"column-action-" + a.id}
      className="mb-2 flex flex-col gap-1"
      onPointerDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
    >
      {auto ? (
        <Button variant="outline" size="sm" onClick={history}>
          <IconBolt className="size-4" />
          {a.label} · {t("kanban:columnAuto")}
        </Button>
      ) : (
        <Button
          size="sm"
          className="h-auto min-h-8 whitespace-normal py-1.5 [overflow-wrap:anywhere] pointer-coarse:min-h-11"
          disabled={!a.enabled || state.pending}
          onClick={() => void state.check(a)}
        >
          <IconPlayerPlay className="size-4 shrink-0" />
          {a.label}
        </Button>
      )}
      {auto && !a.enabled && (
        <span className="text-xs text-muted-foreground">{t("kanban:columnDisabled")}</span>
      )}
      {auto && a.run && (
        <Button
          variant={a.busy ? "secondary" : "ghost"}
          size="sm"
          className="h-auto min-h-8 justify-start text-xs pointer-coarse:min-h-11"
          onClick={() => (a.task ? router.push(linkToTask(a.task)) : history())}
        >
          <span className="min-w-0 truncate" title={title}>
            {title || a.label}
          </span>
          <span className="shrink-0" aria-live="polite">
            {t("kanban:columnStatus." + columnState(a.status, a.busy))}
          </span>
        </Button>
      )}
    </div>
  );
}
