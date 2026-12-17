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
  const { selected, select, start, pending } = state;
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
            if (!open && !pending) select(null);
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                {stepName && stepName + " · "}
                {selected?.label}
              </DialogTitle>
              <DialogDescription>
                {selected?.name} · {t("kanban:columnConfirm")}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" disabled={pending} onClick={() => select(null)}>
                {t("common:cancel")}
              </Button>
              <Button
                data-testid="confirm-column-action"
                disabled={pending}
                onClick={() => void start()}
              >
                {pending ? t("kanban:columnStatus.starting") : selected?.label}
              </Button>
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
  const unknown = state.uncertain === a.trigger;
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
        !a.busy &&
        !unknown && (
          <Button
            size="sm"
            className="h-auto min-h-8 whitespace-normal py-1.5 break-words pointer-coarse:min-h-11"
            disabled={!a.enabled || state.pending}
            onClick={() => state.select(a)}
          >
            <IconPlayerPlay className="size-4 shrink-0" />
            {a.label}
          </Button>
        )
      )}
      {!a.enabled && (
        <span className="text-xs text-muted-foreground">{t("kanban:columnDisabled")}</span>
      )}
      {unknown && (
        <Button variant="outline" onClick={() => void state.recheck()}>
          {t("kanban:columnUnknown")}
        </Button>
      )}
      {a.run && (
        <Button
          variant={a.busy ? "secondary" : "ghost"}
          size="sm"
          className="h-auto min-h-8 justify-start text-xs pointer-coarse:min-h-11"
          onClick={() => (a.task ? router.push("/t/" + a.task) : history())}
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
