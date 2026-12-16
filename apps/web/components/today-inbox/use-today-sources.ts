import { useOpenAssistantHolds } from "@/hooks/domains/assistant-holds/use-assistant-holds";
import { useFeature } from "@/hooks/domains/features/use-feature";
import { useAppStore } from "@/components/state-provider";
import { selectAttentionCount, selectPRAttention } from "@/lib/needs-you-inbox/attention-count";
import { selectFailedInboxRows } from "@/lib/state/slices/failed-inbox/selectors";
import { selectNeedsYouInboxBundles } from "@/lib/state/slices/needs-you-inbox/selectors";
const NO_INBOX = { bundles: [], prTasks: [], attention: 0 };

export function useTodaySources(workspaceId: string) {
  const enabled = useFeature("needsYouInbox");
  const bundles = useAppStore(selectNeedsYouInboxBundles);
  const failedRows = useAppStore(selectFailedInboxRows);
  const holds = useOpenAssistantHolds(workspaceId);
  const prTasks = useAppStore((state) => selectPRAttention(state).tasks);
  const attention = useAppStore(selectAttentionCount);
  return { holds, failedRows, ...(enabled ? { bundles, prTasks, attention } : NO_INBOX) };
}
