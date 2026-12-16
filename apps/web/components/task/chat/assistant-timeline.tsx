import { createContext, useContext } from "react";
import { useTranslation } from "react-i18next";
import { useAppStore } from "@/components/state-provider";
import { isTurnActivity, type RenderItem } from "@/hooks/use-processed-messages";
import { splitReadFiles } from "@/lib/read-selector";
import type { ToolCallMetadata } from "./types";
import { normalizeToolCallStatus } from "./messages/tool-status";
import { formatPromptDuration } from "@/lib/turn-duration";
import type { Message } from "@/lib/types/http";
import "./assistant-timeline.css";

export const Timeline = createContext<"assistant" | "task" | undefined>(undefined);

// Split activity runs share a heading. A partial page cannot establish the
// ordinal of a turn in the whole conversation.
export type Round = { number: number | null; files: Set<string> };

function collectFiles(round: Round, messages: Message[]) {
  for (const message of messages) {
    if (message.type !== "tool_read") continue;
    const metadata = message.metadata as ToolCallMetadata | undefined;
    const path = metadata?.normalized?.read_file?.file_path;
    if (!path || normalizeToolCallStatus(metadata?.status) !== "complete") continue;
    for (const file of splitReadFiles(path)) round.files.add(file.path);
  }
}

export function roundHeadings(items: readonly RenderItem[], partial: boolean) {
  const turns = new Map<string, number>();
  const seen = new Map<string, Round>();
  const headings = new Map<number, Round>();
  items.forEach((item, index) => {
    if (item.type !== "turn_group" && item.type !== "message") return;
    const id = item.type === "turn_group" ? item.turnId : item.message.turn_id;
    if (!id) return;
    if (!turns.has(id)) turns.set(id, turns.size + 1);
    if (item.type === "message" ? !isTurnActivity(item.message) : item.activityChip) return;
    let round = seen.get(id);
    if (!round) {
      round = { number: partial ? null : (turns.get(id) ?? null), files: new Set<string>() };
      seen.set(id, round);
      headings.set(index, round);
    }
    collectFiles(round, item.type === "message" ? [item.message] : item.messages);
  });
  return headings;
}

export function RoundHeading({ number, files }: Round) {
  const { t } = useTranslation();
  return (
    <div className="round-heading" data-testid="timeline-round">
      {number === null ? t("task:activity") : t("chat:timelineRound", { number })}
      {files.size > 0 && <span>{t("chat:timelineFiles", { count: files.size })}</span>}
    </div>
  );
}

function AgentName({ sessionId }: { sessionId: string }) {
  const { t } = useTranslation();
  const label = useAppStore((state) => {
    const id =
      state.taskSessions.items[sessionId]?.agent_profile_id ??
      state.quickChat.sessions.find((s) => s.sessionId === sessionId)?.agentProfileId;
    return state.agentProfiles.items.find((profile) => profile.id === id)?.label;
  });
  return (
    <div className="timeline-author" data-testid="timeline-author">
      {label?.split(" • ").at(-1) || t("task:agent")}
    </div>
  );
}

export function TimelineAuthor({ sessionId }: { sessionId?: string | null }) {
  const timeline = useContext(Timeline);
  return timeline && sessionId ? <AgentName sessionId={sessionId} /> : null;
}

export function StepTime({ message }: { message: Message }) {
  const { t } = useTranslation();
  const ms = message.metadata?.duration_ms;
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms < 0) return null;
  const s = t("task:durationUnitSeconds");
  return (
    <span className="step-time">
      {ms < 1000
        ? "<1" + s
        : formatPromptDuration(Math.floor(ms / 1000), {
            s,
            m: t("task:durationUnitMinutes"),
            h: t("task:durationUnitHours"),
          })}
    </span>
  );
}
