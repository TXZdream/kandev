import type { TaskStatusSummary } from "@/lib/types/task-status-summary";

export type Observation = {
  step?: string;
  state?: string;
  outcome?: string;
  revision?: number;
  updated?: number;
};
type Entry = Observation & { pending: boolean; generation: number };

function mergeObservation(previous: Entry | undefined, observation: Observation) {
  const next = { ...previous };
  if (observation.updated === undefined || observation.updated >= (previous?.updated ?? 0)) {
    if (observation.state) next.state = observation.state;
    if (observation.step) next.step = observation.step;
    if (observation.updated) next.updated = observation.updated;
  }
  if (observation.outcome && (observation.revision ?? 0) >= (previous?.revision ?? 0)) {
    next.outcome = observation.outcome;
    next.revision = observation.revision;
  }
  return next;
}
export function observeTaskUpdate(previous: Entry | undefined, observation: Observation): Entry {
  const next = mergeObservation(previous, observation);
  const changed =
    previous &&
    (["step", "state", "outcome"] as const).some(
      (field) => previous[field] !== undefined && previous[field] !== next[field],
    );
  if (
    previous &&
    !changed &&
    previous.step === next.step &&
    previous.state === next.state &&
    previous.outcome === next.outcome &&
    previous.updated === next.updated &&
    previous.revision === next.revision
  )
    return previous;
  return {
    ...next,
    pending: !!(changed || previous?.pending),
    generation: (previous?.generation ?? 0) + (changed ? 1 : 0),
  };
}

export function acknowledgeUpdate(entry: Entry, generation: number): Entry {
  return entry.pending && entry.generation === generation ? { ...entry, pending: false } : entry;
}

function summaryOutcome(summary: TaskStatusSummary) {
  const state = summary.primary_session?.state;
  const running =
    summary.has_running_session ||
    state === "STARTING" ||
    state === "RUNNING" ||
    summary.foreground_activity === "background";
  if (summary.pending_action) return summary.pending_action;
  if (summary.active_error || summary.task_error || summary.turn_error || state === "FAILED")
    return "failed";
  if (running) return "working";
  return summary.completion_gate?.blocked ? "blocked" : "idle";
}
export function summaryObservation(summary?: TaskStatusSummary | null): Observation {
  if (!summary) return {};
  const outcome = summaryOutcome(summary);
  return { revision: summary.revision, outcome };
}

const limit = 500;
export function createUpdateTracker(key: string | null) {
  const entries = new Map<string, Entry>();
  const listeners = new Set<() => void>();
  let scheduled = false;
  try {
    const saved = key && localStorage.getItem(key);
    if (saved)
      for (const [id, entry] of JSON.parse(saved).slice(-limit)) {
        if (
          typeof id === "string" &&
          typeof entry?.pending === "boolean" &&
          Number.isSafeInteger(entry.generation)
        )
          entries.set(id, entry);
      }
  } catch {
    entries.clear();
  }
  function write(id: string, entry: Entry) {
    if (entries.get(id) === entry) return;
    entries.delete(id);
    entries.set(id, entry);
    if (entries.size > limit) entries.delete(entries.keys().next().value!);
    if (scheduled) return;
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      listeners.forEach((fn) => fn());
      try {
        if (key) localStorage.setItem(key, JSON.stringify([...entries]));
      } catch {
        /* Keep the in-memory snapshot when storage is unavailable. */
      }
    });
  }
  return {
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    pending(id: string) {
      const item = entries.get(id);
      return item?.pending ? item.generation : 0;
    },
    observe(id: string, input: Observation) {
      write(id, observeTaskUpdate(entries.get(id), input));
    },
    read(id: string, generation: number) {
      const entry = entries.get(id);
      if (entry) write(id, acknowledgeUpdate(entry, generation));
    },
  };
}
