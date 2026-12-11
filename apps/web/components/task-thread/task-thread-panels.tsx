"use client";

import { useState } from "react";
import { IconLayoutSidebarRight, IconX } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { Button } from "@kandev/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@kandev/ui/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@kandev/ui/sheet";
import { useResponsiveBreakpoint } from "@/hooks/use-responsive-breakpoint";
import { useFeature } from "@/hooks/domains/features/use-feature";
import { pluginRegistry, usePluginRegistry } from "@/lib/plugins/registry";
import { pluginPanelId, resolveTaskPanelTitle } from "@/lib/state/layout-manager/plugin-panels";
import { PluginTaskPanel, registrationIsVisible } from "@/components/task/plugin-task-panel";
import { useTaskPanelContext } from "@/components/task/task-panel-context";
import { TaskPlanPanel } from "@/components/task/task-plan-panel";
import { BackgroundWorkMobilePanel } from "@/components/task/chat/background-work/background-work-mobile-surface";
import type { PluginPresentation, PluginSessionKind } from "@/lib/plugins/types";

type PanelEntry =
  | { kind: "plan"; id: "plan"; title: string }
  | { kind: "background-work"; id: "background-work"; title: string }
  | { kind: "plugin"; id: string; title: string; pluginId: string; panelKey: string };

function usePanelEntries(
  taskId: string,
  sessionId: string | null,
  sessionKind: PluginSessionKind,
  presentation: PluginPresentation,
): PanelEntry[] {
  const { t } = useTranslation();
  usePluginRegistry();
  const backgroundWork = useFeature("agentBackgroundWork");
  const context = useTaskPanelContext(taskId, sessionId, sessionKind, presentation);
  const entries: PanelEntry[] = [{ kind: "plan", id: "plan", title: t("task:plan") }];
  if (backgroundWork && sessionId && sessionKind === "managed") {
    entries.push({
      kind: "background-work",
      id: "background-work",
      title: t("task:backgroundWorkOverview"),
    });
  }
  if (context) {
    for (const registration of pluginRegistry.getTaskPanels()) {
      if (presentation === "mobile" && !registration.mobileEnabled) continue;
      if (!registrationIsVisible(registration, context)) continue;
      entries.push({
        kind: "plugin",
        id: pluginPanelId(registration.pluginId, registration.id),
        title: resolveTaskPanelTitle(registration),
        pluginId: registration.pluginId,
        panelKey: registration.id,
      });
    }
  }
  return entries;
}

function PanelBody({
  entry,
  taskId,
  sessionId,
  presentation,
  onClose,
}: {
  entry: PanelEntry;
  taskId: string;
  sessionId: string | null;
  presentation: PluginPresentation;
  onClose: () => void;
}) {
  if (entry.kind === "plan") return <TaskPlanPanel taskId={taskId} visible />;
  if (entry.kind === "background-work") {
    return <BackgroundWorkMobilePanel sessionId={sessionId} onClose={onClose} />;
  }
  return (
    <PluginTaskPanel
      pluginId={entry.pluginId}
      panelKey={entry.panelKey}
      panelId={entry.id}
      presentation={presentation}
      onOpenMessage={() => {
        onClose();
        return { status: "unavailable" };
      }}
    />
  );
}

/**
 * Task tools that are not part of the conversation: the plan, background
 * work, and plugin task panels. Each opens beside the thread in a sheet, so
 * the thread stays the one column of the task.
 */
export function TaskThreadPanels({
  taskId,
  sessionId,
  isPassthrough,
}: {
  taskId: string;
  sessionId: string | null;
  isPassthrough: boolean;
}) {
  const { t } = useTranslation();
  const { isMobile } = useResponsiveBreakpoint();
  const presentation: PluginPresentation = isMobile ? "mobile" : "desktop";
  let sessionKind: PluginSessionKind = null;
  if (sessionId) sessionKind = isPassthrough ? "passthrough" : "managed";
  const entries = usePanelEntries(taskId, sessionId, sessionKind, presentation);
  const [openId, setOpenId] = useState<string | null>(null);
  const open = entries.find((entry) => entry.id === openId) ?? null;
  const close = () => setOpenId(null);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="cursor-pointer gap-1.5 max-md:size-11 max-md:px-0 [@media(pointer:coarse)]:min-h-11"
            data-testid="task-thread-panels"
          >
            <IconLayoutSidebarRight className="size-4" aria-hidden="true" />
            <span className="max-md:sr-only">{t("common:panels")}</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {entries.map((entry) => (
            <DropdownMenuItem
              key={entry.id}
              className="cursor-pointer [@media(pointer:coarse)]:min-h-11"
              onSelect={() => setOpenId(entry.id)}
              data-testid={`task-thread-panel-${entry.id}`}
            >
              {entry.title}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <Sheet open={open !== null} onOpenChange={(next) => !next && close()}>
        <SheetContent
          side={isMobile ? "bottom" : "right"}
          className="flex flex-col gap-0 p-0 data-[side=bottom]:h-[calc(100dvh-48px)] data-[side=right]:w-[min(560px,90vw)] data-[side=right]:sm:max-w-none"
          data-testid="task-thread-panel-sheet"
          showCloseButton={false}
        >
          <SheetHeader className="flex-row items-center justify-between gap-2 border-b border-border/70 py-2 pr-2 pl-4">
            <SheetTitle className="text-sm">{open?.title}</SheetTitle>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-8 cursor-pointer max-md:size-11 [@media(pointer:coarse)]:size-11"
              aria-label={t("common:close")}
              onClick={close}
              data-testid="task-thread-panel-close"
            >
              <IconX className="size-4" aria-hidden="true" />
            </Button>
          </SheetHeader>
          <div className="flex min-h-0 flex-1 flex-col overflow-auto p-2">
            {open && (
              <PanelBody
                entry={open}
                taskId={taskId}
                sessionId={sessionId}
                presentation={presentation}
                onClose={close}
              />
            )}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
