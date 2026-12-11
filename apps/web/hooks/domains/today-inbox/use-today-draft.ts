import { useCallback, useState } from "react";
import { getSessionStorage, removeSessionStorage, setSessionStorage } from "@/lib/local-storage";

const TODAY_DRAFT_KEY = "kandev.todayDraft";

function draftKey(workspaceId: string | null): string {
  return `${TODAY_DRAFT_KEY}.${workspaceId ?? "none"}`;
}

/**
 * The Today composer's unsent goal, kept per workspace for the browser tab so
 * a visit to System Setup or a task returns to the same text.
 */
export function useTodayDraft(workspaceId: string | null): [string, (goal: string) => void] {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const key = draftKey(workspaceId);
  const goal = drafts[key] ?? getSessionStorage(key, "");
  const setGoal = useCallback(
    (next: string) => {
      setDrafts((current) => ({ ...current, [key]: next }));
      if (next === "") removeSessionStorage(key);
      else setSessionStorage(key, next);
    },
    [key],
  );
  return [goal, setGoal];
}
