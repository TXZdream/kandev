import { useEffect, useState } from "react";
import { listTaskSessionMessages } from "@/lib/api/domains/session-api";
import { outcomeFromMessages } from "@/lib/today-inbox/task-outcome";
import type { Task } from "@/lib/types/http";

/** Recent messages read per task; the outcome is the newest agent reply among them. */
const MESSAGES_PER_TASK = 20;
/** Outcomes are read only for the rows a user can see without scrolling far. */
const MAX_TASKS = 20;

/** Outcomes by session and task revision, so a re-render never refetches. */
const outcomeCache = new Map<string, string | null>();

function cacheKey(task: Task): string | null {
  return task.primary_session_id ? `${task.primary_session_id}:${task.updated_at}` : null;
}

async function loadOutcome(task: Task, key: string): Promise<string | null> {
  const cached = outcomeCache.get(key);
  if (cached !== undefined) return cached;
  const response = await listTaskSessionMessages(task.primary_session_id as string, {
    limit: MESSAGES_PER_TASK,
    sort: "desc",
  });
  const outcome = outcomeFromMessages(response.messages) ?? null;
  outcomeCache.set(key, outcome);
  return outcome;
}

/** One-sentence outcomes from each task's latest agent reply, keyed by task ID. */
export function useTaskOutcomes(tasks: Task[]): Record<string, string> {
  const [outcomes, setOutcomes] = useState<Record<string, string>>({});
  const keys = tasks
    .slice(0, MAX_TASKS)
    .map((task) => `${task.id}=${cacheKey(task) ?? ""}`)
    .join(",");

  useEffect(() => {
    let cancelled = false;
    const visible = tasks.slice(0, MAX_TASKS);
    void Promise.all(
      visible.map(async (task) => {
        const key = cacheKey(task);
        if (!key) return [task.id, null] as const;
        return [task.id, await loadOutcome(task, key).catch(() => null)] as const;
      }),
    ).then((pairs) => {
      if (cancelled) return;
      const next: Record<string, string> = {};
      for (const [taskId, outcome] of pairs) if (outcome) next[taskId] = outcome;
      setOutcomes(next);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keys captures every input that changes the result.
  }, [keys]);

  return outcomes;
}
