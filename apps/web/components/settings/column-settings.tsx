import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@kandev/ui/button";
import { Input } from "@kandev/ui/input";
import { useAppStore } from "@/components/state-provider";
import { useAutomations } from "@/hooks/domains/settings/use-automations";
import { eligibleForColumn } from "@/hooks/domains/kanban/use-column-automations";
import { addTrigger, updateTrigger, deleteTrigger } from "@/lib/api/domains/automation-api";
import type { Automation } from "@/lib/types/automation";
import { toast } from "@/lib/toast/sonner";

export function ColumnSettings({ step }: { step: string }) {
  const workspace = useAppStore((s) => s.workspaces.activeId);
  const { items, refresh, loaded } = useAutomations(workspace);
  const { t } = useTranslation();
  const options = items.filter((a) => eligibleForColumn(a, step));
  if (!loaded || !options.length) return null;
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-medium">{t("kanban:columnAction")}</h3>
      {options.map((a) => (
        <Binding key={a.id + JSON.stringify(a.triggers)} automation={a} refresh={refresh} />
      ))}
    </section>
  );
}
function Binding({ automation: a, refresh }: { automation: Automation; refresh: () => void }) {
  const tr = a.triggers?.find((v) => v.type === "workflow_step");
  const { t } = useTranslation();
  const [label, setLabel] = useState(String(tr?.config.label ?? ""));
  const [auto, setAuto] = useState(tr?.config.mode === "on_entry");
  const [busy, setBusy] = useState(false);
  async function save(remove = false) {
    setBusy(true);
    const config = {
      workflow_id: a.workflow_id,
      step_id: a.workflow_step_id,
      label: label.trim(),
      mode: auto ? "on_entry" : "manual",
    };
    try {
      if (remove && tr) await deleteTrigger(tr.id);
      else if (tr) await updateTrigger(tr.id, { config, enabled: true });
      else await addTrigger({ automation_id: a.id, type: "workflow_step", enabled: true, config });
      refresh();
      toast.success(t("kanban:columnSaved"));
    } catch {
      toast.error(t("kanban:columnError"));
    } finally {
      setBusy(false);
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
        {t(auto ? "kanban:columnWarning" : "kanban:columnConfirm")}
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
