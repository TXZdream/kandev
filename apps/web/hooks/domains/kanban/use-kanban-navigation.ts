"use client";

import { useTaskConversation } from "@/components/task/task-conversation-context";
import { useCallback } from "react";
import { useRouter } from "@/lib/routing/client-router";
import { linkToTask } from "@/lib/links";
import type { Task } from "@/components/kanban-card";

type NavigationOptions = {
  enablePreviewOnClick?: boolean;
  isMobile?: boolean;
  onPreviewTask?: (task: Task) => void;
  onOpenTask?: (task: Task) => void;
};

export function useKanbanNavigation({
  enablePreviewOnClick,
  isMobile,
  onPreviewTask,
  onOpenTask,
}: NavigationOptions) {
  const router = useRouter();
  const panel = useTaskConversation();

  const navigateToTask = useCallback(
    (task: Task) => {
      if (onOpenTask) onOpenTask(task);
      else router.push(linkToTask(task.id));
    },
    [onOpenTask, router],
  );

  const handleOpenTask = useCallback(
    (task: Task) => {
      navigateToTask(task);
    },
    [navigateToTask],
  );

  const handleCardClick = useCallback(
    (task: Task) => {
      if (panel && (isMobile || !enablePreviewOnClick || panel.target || !onPreviewTask)) {
        panel.open(task.id);
        return;
      }
      if (isMobile || !enablePreviewOnClick) {
        navigateToTask(task);
      } else if (onPreviewTask) {
        onPreviewTask(task);
      } else {
        navigateToTask(task);
      }
    },
    [isMobile, enablePreviewOnClick, onPreviewTask, navigateToTask, panel],
  );

  return { handleOpenTask, handleCardClick };
}
