"use client";

import { useEffect, useState } from "react";

import { FirstRunOnboarding } from "@/components/first-run-onboarding";
import { KanbanWithPreview } from "@/components/kanban-with-preview";
import { useTaskListingView } from "@/hooks/use-task-listing-view";
import { BOARD_GRAPH_FOCUS_PARAM, linkToTasks, linkToThreads } from "@/lib/links";
import { useRouter, useSearchParams } from "@/lib/routing/client-router";
import { resolveHomeTaskListingRedirect } from "@/lib/task-listing/view-preference";

type PageClientProps = {
  workspaceId?: string;
  initialTaskId?: string;
  initialSessionId?: string;
};

/** The listing page that renders the remembered view, unless the URL selects something here. */
function useRememberedListingHref({
  workspaceId,
  initialTaskId,
  initialSessionId,
}: PageClientProps): string | null {
  const searchParams = useSearchParams();
  const { preferredView } = useTaskListingView();
  if (["workflowId", "taskId", "sessionId"].some((param) => searchParams.get(param))) return null;
  const view = resolveHomeTaskListingRedirect(preferredView, initialTaskId, initialSessionId);
  if (view === "threads") return linkToThreads(workspaceId);
  return view === "list" ? linkToTasks(workspaceId) : null;
}

export function PageClient(props: PageClientProps) {
  const router = useRouter();
  const hasBoardGraphFocus = Boolean(useSearchParams().get(BOARD_GRAPH_FOCUS_PARAM));
  const listingHref = useRememberedListingHref(props);
  const [boardKey, setBoardKey] = useState(0);

  useEffect(() => {
    if (listingHref) router.replace(listingHref);
  }, [listingHref, router]);

  return (
    <>
      <FirstRunOnboarding
        deferred={hasBoardGraphFocus}
        onComplete={() => setBoardKey((previous) => previous + 1)}
      />
      <KanbanWithPreview
        key={boardKey}
        initialTaskId={props.initialTaskId}
        initialSessionId={props.initialSessionId}
      />
    </>
  );
}
