import {
  IconChevronDown,
  IconChevronRight,
  IconCircleCheck,
  IconCircleX,
  IconCircleMinus,
  IconClock,
  IconLoader2,
  IconLock,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import type { TurnGroup } from "@/hooks/use-processed-messages";
import { normalizeToolCallStatus } from "./tool-status";
import type { ToolCallMetadata } from "../types";

function phaseState(group: TurnGroup, pending: boolean, running: boolean) {
  if (pending) return [IconLock, "task:permissionRequired", "waiting"] as const;
  if (running) return [IconLoader2, "task:running", "running"] as const;
  const states = group.messages
    .filter((m) => m.type !== "thinking")
    .map((m) => normalizeToolCallStatus((m.metadata as ToolCallMetadata | undefined)?.status));
  if (states.includes("error")) return [IconCircleX, "task:failed", "error"] as const;
  if (states.includes("cancelled")) return [IconCircleMinus, "task:cancelled", "stopped"] as const;
  if (states.some((state) => state !== "complete"))
    return [IconClock, "task:activity", "unknown"] as const;
  return [IconCircleCheck, "task:completed", "complete"] as const;
}

type Props = {
  group: TurnGroup;
  pending: boolean;
  running: boolean;
  expanded: boolean;
  toggle: () => void;
};

export function PhaseHeader({ group, pending, running, expanded, toggle }: Props) {
  const { t } = useTranslation();
  const [Icon, label, state] = phaseState(group, pending, running);
  const Chevron = expanded ? IconChevronDown : IconChevronRight;
  const filesOnly =
    group.messages.some((m) => m.type === "tool_read") &&
    group.messages.every((m) => m.type === "thinking" || m.type === "tool_read");
  const hasThinking = group.messages.some((m) => m.type === "thinking");
  return (
    <button
      type="button"
      className="phase-header"
      data-state={state}
      aria-expanded={expanded}
      aria-disabled={pending}
      onClick={pending ? undefined : toggle}
    >
      <Icon
        size={18}
        aria-hidden="true"
        className={state === "running" ? "motion-safe:animate-spin" : undefined}
      />
      {filesOnly && state === "complete" ? (
        <span>
          {t("chat:timelineReadFiles")}
          <span className="sr-only"> {t(label)}</span>
        </span>
      ) : (
        <span>{t(label)}</span>
      )}
      <span className="phase-summary">
        {t(hasThinking ? "chat:timelineSteps" : "chat:turnGroupToolCalls", {
          count: group.messages.length,
        })}
      </span>
      {!pending && <Chevron size={16} aria-hidden="true" />}
    </button>
  );
}
