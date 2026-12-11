"use client";

import type { ReactNode } from "react";
import { IconAlertTriangle, IconArrowBackUp, IconCheck } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { Button } from "@kandev/ui/button";
import { PageShell } from "@/components/page-shell";
import { useAppStore } from "@/components/state-provider";
import { captureQuickChatLauncherFocus } from "@/components/quick-chat/quick-chat-focus";
import { useReceiptSummary } from "@/components/quick-chat/change-receipts";
import { holdActionName, holdAffectedNames } from "@/components/assistant-holds/hold-action-name";
import { TodayEmptyLine, TodayRowList } from "@/components/today-inbox/today-group";
import { useChangeHistory } from "@/hooks/domains/today-inbox/use-change-history";
import { formatRelativeTime } from "@/lib/i18n/formats";
import type { ChangeHistoryEntry } from "@/lib/today-inbox/change-history";
import type { AssistantHold } from "@/lib/types/assistant-hold";
import type { WorkspaceChange } from "@/lib/types/workspace-change";

function OpenConversationButton({ sessionId }: { sessionId: string | undefined }) {
  const { t } = useTranslation();
  const workspaceId = useAppStore((state) => state.workspaces.activeId);
  const openQuickChat = useAppStore((state) => state.openQuickChat);
  if (!sessionId || !workspaceId) return null;
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="h-8 shrink-0 cursor-pointer px-2 text-muted-foreground pointer-coarse:min-h-11"
      onClick={() => {
        captureQuickChatLauncherFocus({ silent: false });
        openQuickChat(sessionId, workspaceId);
      }}
    >
      {t("today:openConversation")}
    </Button>
  );
}

function HistoryRow({
  icon,
  title,
  detail,
  at,
  sessionId,
}: {
  icon: ReactNode;
  title: ReactNode;
  detail?: ReactNode;
  at: string;
  sessionId?: string;
}) {
  return (
    <div className="flex items-center gap-3 px-4 py-2.5" data-testid="change-history-row">
      <span className="flex size-5 shrink-0 items-center justify-center text-muted-foreground">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm">{title}</span>
        <span className="block truncate text-xs text-muted-foreground">
          {detail}
          <span className="md:hidden">
            {detail ? " · " : ""}
            {formatRelativeTime(at)}
          </span>
        </span>
      </span>
      <time
        dateTime={at}
        className="shrink-0 text-xs tabular-nums text-muted-foreground max-md:hidden"
      >
        {formatRelativeTime(at)}
      </time>
      <OpenConversationButton sessionId={sessionId} />
    </div>
  );
}

function ChangeEntryRow({ change }: { change: WorkspaceChange }) {
  const { t } = useTranslation();
  const summary = useReceiptSummary(change);
  const undone = change.status === "undone";
  const detail = [
    change.source === "user" ? t("today:changeByYou") : t("today:changeByAssistant"),
    undone ? t("chat:changeReceiptUndone") : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <HistoryRow
      icon={undone ? <IconArrowBackUp className="size-4" /> : <IconCheck className="size-4" />}
      title={<span className={undone ? "line-through text-muted-foreground" : ""}>{summary}</span>}
      detail={detail}
      at={change.created_at}
      sessionId={change.session_id}
    />
  );
}

function HoldEntryRow({ hold, at }: { hold: AssistantHold; at: string }) {
  const { t } = useTranslation();
  const names = holdAffectedNames(hold);
  return (
    <HistoryRow
      icon={<IconAlertTriangle className="size-4" />}
      title={names ? `${holdActionName(hold, t)}: ${names}` : holdActionName(hold, t)}
      detail={t("today:changeConfirmedIrreversible")}
      at={at}
      sessionId={hold.session_id}
    />
  );
}

function EntryRow({ entry }: { entry: ChangeHistoryEntry }) {
  return entry.kind === "change" ? (
    <ChangeEntryRow change={entry.change} />
  ) : (
    <HoldEntryRow hold={entry.hold} at={entry.at} />
  );
}

/** Every change the assistant or the user made to this workspace, newest first. */
export function ChangeHistoryPageClient() {
  const { t } = useTranslation();
  const workspaceId = useAppStore((state) => state.workspaces.activeId);
  const { state, retry } = useChangeHistory(workspaceId);
  return (
    <PageShell title={t("today:changeHistory")}>
      <div
        className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-6 md:px-6"
        data-testid="change-history"
      >
        {state.status === "error" && (
          <div role="alert" className="flex items-center gap-3 text-sm text-muted-foreground">
            {t("today:changeHistoryLoadFailed")}
            <Button variant="outline" size="sm" className="cursor-pointer" onClick={retry}>
              {t("today:retry")}
            </Button>
          </div>
        )}
        {state.entries.length > 0 ? (
          <TodayRowList testId="change-history-list">
            {state.entries.map((entry) => (
              <EntryRow key={entry.key} entry={entry} />
            ))}
          </TodayRowList>
        ) : (
          state.status === "ready" && (
            <TodayEmptyLine>{t("today:changeHistoryEmpty")}</TodayEmptyLine>
          )
        )}
      </div>
    </PageShell>
  );
}
