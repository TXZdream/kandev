import { useOpenAssistantHolds } from "@/hooks/domains/assistant-holds/use-assistant-holds";
import { useFeature } from "@/hooks/domains/features/use-feature";
import { useAppStore } from "@/components/state-provider";
import { selectAttentionCount, selectPRAttention } from "@/lib/needs-you-inbox/attention-count";
import { selectFailedInboxRows } from "@/lib/state/slices/failed-inbox/selectors";
import { selectNeedsYouInboxBundles } from "@/lib/state/slices/needs-you-inbox/selectors";
const NO_INBOX = { bundles: [], prTasks: [] };

export function useTodaySources(workspaceId: string) {
  const enabled = useFeature("needsYouInbox");
  const bundles = useAppStore((state) =>
    enabled ? selectNeedsYouInboxBundles(state) : NO_INBOX.bundles,
  );
  const failedRows = useAppStore(selectFailedInboxRows);
  const holds = useOpenAssistantHolds(workspaceId);
  const prTasks = useAppStore((state) =>
    enabled ? selectPRAttention(state).tasks : NO_INBOX.prTasks,
  );
  const attention = useAppStore((state) => (enabled ? selectAttentionCount(state) : 0));
  return { holds, failedRows, bundles, prTasks, attention };
}
