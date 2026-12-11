"use client";

import { useState, type FormEvent } from "react";
import { IconAdjustmentsHorizontal } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { Button } from "@kandev/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@kandev/ui/select";
import { useAppStore } from "@/components/state-provider";
import { ChangeReceipt } from "@/components/quick-chat/change-receipts";
import { useFeature } from "@/hooks/domains/features/use-feature";
import { updateWorkspaceDefaultAgent } from "@/lib/api/domains/workspace-change-api";
import { isSelectableAgentProfile } from "@/lib/state/slices/settings/types";
import type { WorkspaceChange } from "@/lib/types/workspace-change";
import { ApplyRow } from "./apply-row";
import { InPlaceSheet } from "./in-place-sheet";

const NO_DEFAULT = "none";

/** Today header entry that edits the active workspace's defaults in place. */
export function WorkspaceDefaultsButton() {
  const { t } = useTranslation("today");
  const workspaceId = useAppStore((state) => state.workspaces.activeId);
  const [open, setOpen] = useState(false);
  if (!workspaceId) return null;
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        className="h-8 cursor-pointer gap-1.5 px-2 text-sm text-muted-foreground max-md:size-11 max-md:px-0"
        aria-label={t("workspaceDefaults")}
        onClick={() => setOpen(true)}
        data-testid="today-workspace-defaults"
      >
        <IconAdjustmentsHorizontal className="size-4" aria-hidden="true" />
        <span className="max-md:sr-only">{t("workspaceDefaults")}</span>
      </Button>
      {open && (
        <WorkspaceDefaultsOverlay workspaceId={workspaceId} onClose={() => setOpen(false)} />
      )}
    </>
  );
}

function WorkspaceDefaultsOverlay({
  workspaceId,
  onClose,
}: {
  workspaceId: string;
  onClose: () => void;
}) {
  const { t } = useTranslation("today");
  const [changes, setChanges] = useState<WorkspaceChange[]>([]);
  const replaceChange = (next: WorkspaceChange) =>
    setChanges((list) => list.map((item) => (item.id === next.id ? next : item)));
  return (
    <InPlaceSheet
      open
      onClose={onClose}
      title={t("workspaceDefaults")}
      testId="workspace-defaults-overlay"
    >
      <div className="flex flex-col gap-4 p-2">
        <DefaultAgentForm
          workspaceId={workspaceId}
          onApplied={(change) => setChanges((list) => [...list, change])}
        />
        {changes.length > 0 && (
          <ul className="border-t border-border pt-2">
            {changes.map((change) => (
              <ChangeReceipt key={change.id} change={change} onChange={replaceChange} />
            ))}
          </ul>
        )}
      </div>
    </InPlaceSheet>
  );
}

function useAgentProfileChoices() {
  const profiles = useAppStore((state) => state.agentProfiles.items);
  const dynamicRouting = useFeature("dynamicAgentRouting");
  return profiles.filter((profile) => isSelectableAgentProfile(profile, dynamicRouting));
}

function DefaultAgentForm({
  workspaceId,
  onApplied,
}: {
  workspaceId: string;
  onApplied: (change: WorkspaceChange) => void;
}) {
  const { t } = useTranslation("today");
  const saved = useAppStore(
    (state) =>
      state.workspaces.items.find((item) => item.id === workspaceId)?.default_agent_profile_id ??
      "",
  );
  const profiles = useAgentProfileChoices();
  const [draft, setDraft] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const value = draft ?? saved;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (value === saved || pending) return;
    setPending(true);
    setFailed(false);
    try {
      const change = await updateWorkspaceDefaultAgent(workspaceId, value);
      setDraft(null);
      if (change) onApplied(change);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  };

  return (
    <form className="flex flex-col gap-2" onSubmit={(event) => void submit(event)}>
      <label className="text-xs font-medium text-muted-foreground" id="default-agent-label">
        {t("workspaceDefaultAgent")}
      </label>
      <Select
        value={value || NO_DEFAULT}
        onValueChange={(next) => setDraft(next === NO_DEFAULT ? "" : next)}
      >
        <SelectTrigger
          className="w-full max-md:h-11"
          aria-labelledby="default-agent-label"
          data-testid="workspace-default-agent"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NO_DEFAULT}>{t("workspaceNoDefaultAgent")}</SelectItem>
          {profiles.map((profile) => (
            <SelectItem key={profile.id} value={profile.id}>
              {profile.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <ApplyRow disabled={value === saved || pending} testId="workspace-defaults-apply" />
      {failed && (
        <p role="alert" className="text-xs text-destructive">
          {t("workspaceDefaultsFailed")}
        </p>
      )}
    </form>
  );
}
