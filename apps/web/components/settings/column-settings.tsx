import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { IconPlus } from "@tabler/icons-react";
import { Button } from "@kandev/ui/button";
import { Input } from "@kandev/ui/input";
import { Dialog, DialogContent, DialogTitle, DialogFooter } from "@kandev/ui/dialog";
import { Drawer, DrawerContent, DrawerTitle, DrawerFooter } from "@kandev/ui/drawer";
import { useResponsiveBreakpoint } from "@/hooks/use-responsive-breakpoint";
import { createFocusReturnHandler } from "@/lib/dialog-focus-return";
import {
  addTrigger,
  updateTrigger,
  deleteTrigger,
  listAutomations,
} from "@/lib/api/domains/automation-api";
import type { Automation } from "@/lib/types/automation";
import type { WorkflowStep } from "@/lib/types/http";
import { toast } from "@/lib/toast/sonner";
import { columnChoices } from "./column-choices";

type Props = { workspace: string; step?: WorkflowStep; steps: WorkflowStep[] };

function useChoices(workspace: string) {
  const [items, setItems] = useState<Automation[]>([]);
  const [phase, setPhase] = useState<"loading" | "ready" | "error">("loading");
  const generation = useRef(0);
  const load = useCallback(async () => {
    const current = ++generation.current;
    setPhase("loading");
    try {
      const data = await listAutomations(workspace);
      if (current !== generation.current) return;
      setItems(data ?? []);
      setPhase("ready");
    } catch {
      if (current === generation.current) {
        setItems([]);
        setPhase("error");
      }
    }
  }, [workspace]);
  useEffect(() => {
    void load();
    return () => {
      generation.current++;
    };
  }, [load]);
  return { items, phase, load };
}

export function ColumnSettings({ step, steps, workspace }: Props) {
  const { t } = useTranslation();
  if (!step) return <p className="text-sm text-muted-foreground">{t("kanban:columnSaveFirst")}</p>;
  return <SavedColumn step={step} steps={steps} workspace={workspace} />;
}

function SavedColumn({ step, steps, workspace }: Required<Props>) {
  const { t } = useTranslation();
  const { items, phase, load } = useChoices(workspace);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [selected, select] = useState("");
  const opener = useRef<HTMLButtonElement>(null);
  const choices = columnChoices(items, workspace, step);
  const choice = choices.find((c) => c.automation.id === selected && !c.reasons.length);
  const bound = items.filter(
    (a) =>
      a.workspace_id === workspace &&
      a.workflow_id === step.workflow_id &&
      a.workflow_step_id === step.id &&
      a.triggers?.some((tr) => tr.type === "workflow_step"),
  );
  const refresh = (saved: boolean) => {
    select("");
    if (saved) setOpen(false);
    void load();
  };
  return (
    <section className="space-y-3 rounded-lg border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium">{t("kanban:columnAction")}</h3>
        <Button
          ref={opener}
          type="button"
          size="sm"
          variant="outline"
          className="pointer-coarse:min-h-11"
          data-testid="link-existing-automation"
          onClick={() => {
            select("");
            setOpen(true);
            void load();
          }}
        >
          <IconPlus className="size-4" />
          {t("kanban:columnExisting")}
        </Button>
      </div>
      {bound.map((a) => (
        <Binding key={a.id + JSON.stringify(a.triggers)} automation={a} refresh={refresh} />
      ))}
      {open && (
        <Picker
          title={t("kanban:columnExisting") + " · " + step.name}
          close={() => {
            if (!busy) setOpen(false);
          }}
          busy={busy}
          focus={createFocusReturnHandler(opener)}
        >
          {phase === "loading" && <p role="status">{t("common:loading")}</p>}
          {phase === "error" && (
            <div role="alert">
              {t("kanban:columnLoadError")}{" "}
              <Button type="button" onClick={() => void load()}>
                {t("kanban:columnRetry")}
              </Button>
            </div>
          )}
          {phase === "ready" && (
            <>
              <Choices
                choices={choices}
                steps={steps}
                selected={selected}
                select={select}
                busy={busy}
              />
              {choice && (
                <Binding
                  key={choice.automation.id}
                  automation={choice.automation}
                  refresh={refresh}
                  onBusy={setBusy}
                />
              )}
            </>
          )}
        </Picker>
      )}
    </section>
  );
}

function Picker({
  title,
  close,
  busy,
  children,
  focus,
}: {
  title: string;
  close: () => void;
  busy: boolean;
  children: ReactNode;
  focus: ReturnType<typeof createFocusReturnHandler>;
}) {
  const { t } = useTranslation();
  const { isMobile } = useResponsiveBreakpoint();
  const content = (
    <div className="min-h-0 space-y-3 overflow-y-auto overscroll-contain px-1 text-sm">
      {children}
    </div>
  );
  const cancel = (
    <Button type="button" variant="outline" disabled={busy} onClick={close}>
      {t("common:cancel")}
    </Button>
  );
  if (isMobile)
    return (
      <Drawer
        open
        onOpenChange={(v) => {
          if (!v) close();
        }}
        dismissible={!busy}
      >
        <DrawerContent
          aria-describedby={undefined}
          onCloseAutoFocus={focus}
          className="flex max-h-[90dvh] flex-col gap-3 px-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
        >
          <DrawerTitle className="break-words">{title}</DrawerTitle>
          {content}
          <DrawerFooter className="p-0">{cancel}</DrawerFooter>
        </DrawerContent>
      </Drawer>
    );
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v) close();
      }}
    >
      <DialogContent
        aria-describedby={undefined}
        onCloseAutoFocus={focus}
        className="flex max-h-[85dvh] flex-col"
      >
        <DialogTitle className="break-words">{title}</DialogTitle>
        {content}
        <DialogFooter>{cancel}</DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Choices({
  choices,
  steps,
  selected,
  select,
  busy,
}: {
  choices: ReturnType<typeof columnChoices>;
  steps: WorkflowStep[];
  selected: string;
  select: (id: string) => void;
  busy: boolean;
}) {
  const { t } = useTranslation();
  if (!choices.length) return <p>{t("kanban:columnEmpty")}</p>;
  return (
    <fieldset className="space-y-2" disabled={busy}>
      {choices.every((c) => c.reasons.length > 0) && <p>{t("kanban:columnBlocked")}</p>}
      {choices.map(({ automation: a, reasons }) => {
        const destination = steps.find((s) => s.id === a.workflow_step_id)?.name;
        return (
          <label
            key={a.id}
            className="flex min-h-11 items-start gap-3 rounded-md border p-3 has-checked:border-primary has-checked:bg-accent has-enabled:cursor-pointer"
          >
            <input
              className="mt-1"
              type="radio"
              name="automation"
              disabled={!!reasons.length}
              checked={selected === a.id}
              onChange={() => select(a.id)}
            />
            <span className="min-w-0 [overflow-wrap:anywhere]">
              {a.name}
              {reasons.map((r) => (
                <span key={r} className="block text-xs text-muted-foreground">
                  {r === "step" && destination
                    ? t("kanban:columnDestination", { name: destination })
                    : t("kanban:columnReasons." + r)}
                </span>
              ))}
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}
function Binding({
  automation: a,
  refresh,
  onBusy,
}: {
  automation: Automation;
  refresh: (saved: boolean) => void;
  onBusy?: (busy: boolean) => void;
}) {
  const tr = a.triggers?.find((v) => v.type === "workflow_step");
  const { t } = useTranslation();
  const [label, setLabel] = useState(String(tr?.config.label ?? ""));
  const [auto, setAuto] = useState(tr?.config.mode === "on_entry");
  const [busy, setBusy] = useState(false);
  async function save(remove = false) {
    if (busy) return;
    setBusy(true);
    onBusy?.(true);
    const config = {
      workflow_id: a.workflow_id,
      step_id: a.workflow_step_id,
      label: label.trim(),
      mode: auto ? "on_entry" : "manual",
    };
    try {
      if (remove && tr) await deleteTrigger(tr.id);
      else if (tr) await updateTrigger(tr.id, { config, enabled: tr.enabled });
      else
        await addTrigger({
          expected_revision: a.resource_revision,
          automation_id: a.id,
          type: "workflow_step",
          enabled: true,
          config,
        });
      refresh(true);
      toast.success(t("kanban:columnSaved"));
    } catch {
      refresh(false);
      toast.error(t("kanban:columnError"));
    } finally {
      setBusy(false);
      onBusy?.(false);
    }
  }
  return (
    <fieldset
      disabled={busy}
      className="space-y-2 border-t pt-2 text-sm"
      data-testid={"column-settings-" + a.id}
    >
      <div className="font-medium">{a.name}</div>
      <Input
        maxLength={80}
        aria-label={t("kanban:columnLabel")}
        placeholder={a.name}
        value={label}
        onChange={(e) => setLabel(e.target.value)}
      />
      <label className="flex items-center gap-2 py-1">
        <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />
        {t("kanban:columnAuto")}
      </label>
      <p className="text-xs text-muted-foreground">
        {t(auto ? "kanban:columnWarning" : "kanban:columnManualOnly")}
      </p>
      <div className="flex gap-2">
        <Button type="button" size="sm" onClick={() => void save()}>
          {t(tr ? "common:save" : "kanban:columnLink")}
        </Button>
        {tr && (
          <Button type="button" size="sm" variant="outline" onClick={() => void save(true)}>
            {t("kanban:columnUnlink")}
          </Button>
        )}
      </div>
    </fieldset>
  );
}
