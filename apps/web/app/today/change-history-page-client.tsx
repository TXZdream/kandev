"use client";

import { useState } from "react";
import TaskLink from "@/components/routing/task-link";
import { IconAlertTriangle } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { Button } from "@kandev/ui/button";
import { PageShell } from "@/components/page-shell";
import { useAppStore } from "@/components/state-provider";
import { captureQuickChatLauncherFocus } from "@/components/quick-chat/quick-chat-focus";
import { ChangeReceipt } from "@/components/quick-chat/change-receipts";
import { holdActionName, holdAffectedNames } from "@/components/assistant-holds/hold-action-name";
import { TodayEmptyLine, TodayRowList } from "@/components/today-inbox/today-group";
import { useChangeHistory } from "@/hooks/domains/today-inbox/use-change-history";
import { formatRelativeTime } from "@/lib/i18n/formats";
import type { ChangeHistoryEntry } from "@/lib/today-inbox/change-history";
import type { AssistantHold } from "@/lib/types/assistant-hold";
import type { WorkspaceChange } from "@/lib/types/workspace-change";

function OpenConversationButton({ sessionId, taskId }: { sessionId?: string; taskId?: string }) {
  const { t } = useTranslation();
  const workspaceId = useAppStore((state) => state.workspaces.activeId);
  const openQuickChat = useAppStore((state) => state.openQuickChat);
  const chat = useAppStore((state) =>
    state.quickChat.sessions.find(
      (item) => item.workspaceId === workspaceId && item.sessionId === sessionId,
    ),
  );
  if (!sessionId || !workspaceId) return null;
  if (taskId && !chat)
    return (
      <TaskLink
        taskId={taskId}
        sessionId={sessionId}
        className="inline-flex min-h-8 shrink-0 items-center px-2 text-sm text-muted-foreground hover:underline pointer-coarse:min-h-11"
      >
        {t("today:openConversation")}
      </TaskLink>
    );
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="h-8 shrink-0 cursor-pointer px-2 text-muted-foreground pointer-coarse:min-h-11"
      onClick={() => {
        captureQuickChatLauncherFocus({ silent: false });
        openQuickChat(sessionId, workspaceId, chat?.agentProfileId, chat?.kind, chat?.taskId);
      }}
    >
      {t("today:openConversation")}
    </Button>
  );
}

function HistoryMeta({
  at,
  sessionId,
  taskId,
  detail,
}: {
  at: string;
  sessionId?: string;
  taskId?: string;
  detail: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 pl-6 text-xs text-muted-foreground">
      <span>{detail}</span>
      <time dateTime={at} className="mr-auto tabular-nums">
        {formatRelativeTime(at)}
      </time>
      <OpenConversationButton sessionId={sessionId} taskId={taskId} />
    </div>
  );
}

function ChangeEntryRow({ change }: { change: WorkspaceChange }) {
  const { t } = useTranslation();
  const { mode, user } = useAppStore((state) => state.auth);
  const mine = mode === "disabled" || (!!user && change.actor_user_id === user.id);
  const attribution = mine ? t("today:changeByYou") : t("today:changeByMember");
  const [updated, setUpdated] = useState<WorkspaceChange>();
  return (
    <div className="px-4 py-2" data-testid="change-history-row">
      <ul>
        <ChangeReceipt change={updated ?? change} onChange={setUpdated} />
      </ul>
      <HistoryMeta
        at={change.created_at}
        sessionId={change.session_id}
        taskId={change.task_id}
        detail={change.source === "user" ? attribution : t("today:changeByAssistant")}
      />
    </div>
  );
}

function HoldEntryRow({ hold, at }: { hold: AssistantHold; at: string }) {
  const { t } = useTranslation();
  const names = holdAffectedNames(hold, t);
  return (
    <div className="px-4 py-2" data-testid="change-history-row">
      <div className="flex gap-2 break-words py-1 text-sm">
        <IconAlertTriangle className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0">
          {names ? `${holdActionName(hold, t)}: ${names}` : holdActionName(hold, t)}
        </span>
      </div>
      <HistoryMeta
        at={at}
        sessionId={hold.session_id}
        taskId={hold.task_id}
        detail={t("today:changeConfirmedIrreversible")}
      />
    </div>
  );
}

function EntryRow({ entry }: { entry: ChangeHistoryEntry }) {
  return "change" in entry ? (
    <ChangeEntryRow change={entry.change} />
  ) : (
    <HoldEntryRow hold={entry.hold} at={entry.at} />
  );
}

/** Every change the assistant or the user made to this workspace, newest first. */
export function ChangeHistoryPageClient() {
  const workspaceId = useAppStore((state) => state.workspaces.activeId);
  return <WorkspaceHistory key={workspaceId} workspaceId={workspaceId} />;
}
function WorkspaceHistory({ workspaceId }: { workspaceId?: string | null }) {
  const { t } = useTranslation();
  const { state, load } = useChangeHistory(workspaceId);
  return (
    <PageShell title={t("today:changeHistory")}>
      <div
        className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-6 md:px-6"
        data-testid="change-history"
      >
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
        {state.status === "error" && (
          <div role="alert" className="flex items-center gap-3 text-sm text-muted-foreground">
            {t("today:changeHistoryLoadFailed")}
            <Button variant="outline" size="sm" className="cursor-pointer" onClick={load}>
              {t("today:retry")}
            </Button>
          </div>
        )}
        {state.next && state.status !== "error" && (
          <Button
            type="button"
            variant="outline"
            className="min-h-11 cursor-pointer self-center"
            data-testid="change-history-more"
            onClick={load}
            disabled={state.status === "loading"}
            aria-busy={state.status === "loading"}
          >
            {state.status === "loading" ? t("common:loading") : t("inboxHistory:loadMore")}
          </Button>
        )}
      </div>
    </PageShell>
  );
}
