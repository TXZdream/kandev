"use client";

import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useRouter } from "@/lib/routing/client-router";
import { IconLayoutKanban, IconGitBranch, IconList } from "@tabler/icons-react";
import { searchKeywords } from "@/lib/commands/search-keywords";
import { useRegisterCommands } from "@/hooks/use-register-commands";
import { useKanbanDisplaySettings } from "@/hooks/use-kanban-display-settings";
import { linkToBoard, linkToTasks } from "@/lib/links";
import type { CommandItem } from "@/lib/commands/types";
import { useAppStore } from "@/components/state-provider";
import { useResponsiveBreakpoint } from "@/hooks/use-responsive-breakpoint";

/** Switches between the board and list views from the command palette. */
export function HomepageCommands() {
  const { t } = useTranslation();
  const router = useRouter();
  const { onViewModeChange } = useKanbanDisplaySettings();
  const { isMobile } = useResponsiveBreakpoint();
  const activeWorkspaceId = useAppStore((s) => s.workspaces.activeId);
  const activeWorkflowId = useAppStore((s) => s.workflows.activeId);
  const boardHref = linkToBoard({
    workspaceId: activeWorkspaceId ?? undefined,
    workflowId: activeWorkflowId ?? undefined,
  });
  const tasksHref = linkToTasks(activeWorkspaceId ?? undefined);

  const commands = useMemo<CommandItem[]>(() => {
    const items: CommandItem[] = [
      {
        id: "view-kanban",
        label: t("common:commandSwitchToKanbanView"),
        group: t("common:commandGroupView"),
        icon: <IconLayoutKanban className="size-3.5" />,
        keywords: searchKeywords(t, "common:commandSwitchToKanbanViewKeywords"),
        priority: 0,
        action: () => {
          router.push(boardHref);
          if (!isMobile) onViewModeChange("");
        },
      },
    ];

    if (!isMobile) {
      items.push({
        id: "view-pipeline",
        label: t("common:commandSwitchToPipelineView"),
        group: t("common:commandGroupView"),
        icon: <IconGitBranch className="size-3.5" />,
        keywords: searchKeywords(t, "common:commandSwitchToPipelineViewKeywords"),
        priority: 0,
        action: () => {
          router.push(boardHref);
          onViewModeChange("graph2");
        },
      });
    }

    items.push({
      id: "view-list",
      label: t("common:commandSwitchToListView"),
      group: t("common:commandGroupView"),
      icon: <IconList className="size-3.5" />,
      keywords: searchKeywords(t, "common:commandSwitchToListViewKeywords"),
      priority: 0,
      action: () => router.push(tasksHref),
    });

    return items;
  }, [router, onViewModeChange, isMobile, boardHref, tasksHref, t]);

  useRegisterCommands(commands);

  return null;
}
