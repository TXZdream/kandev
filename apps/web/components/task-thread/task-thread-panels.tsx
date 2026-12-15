"use client";

import type { ReactNode } from "react";
import { IconLayoutGrid, IconLayoutSidebarRight } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { Button } from "@kandev/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@kandev/ui/dropdown-menu";
import Link from "@/components/routing/app-link";
import { canvasHref } from "@/lib/api/domains/canvas-api";
import { useTaskCanvases } from "@/hooks/domains/task/use-task-canvases";
import { useTaskThreadPanelStore } from "@/lib/state/task-thread-panel-store";
import { InPlaceSheet, PanelCloseButton } from "@/components/in-place-config/in-place-sheet";
import { RightSidePanel } from "@/components/right-side-panel";
import { useSidePanelWidth } from "@/hooks/use-side-panel-width";
import { useResponsiveBreakpoint } from "@/hooks/use-responsive-breakpoint";
import { useFeature } from "@/hooks/domains/features/use-feature";
import { pluginRegistry, usePluginRegistry } from "@/lib/plugins/registry";
import { pluginPanelId, resolveTaskPanelTitle } from "@/lib/plugins/task-panel-identity";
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

type TaskThreadPanelsProps = {
  taskId: string;
  sessionId: string | null;
  isPassthrough: boolean;
};

const PANEL_TEST_ID = "task-thread-panel-sheet";
const PANEL_WIDTH_STORAGE_KEY = "kandev.taskPanel.width";
// Narrow enough that the panel docks, rather than floats, on a 1280px window
// with the sidebar expanded.
const PANEL_DEFAULT_WIDTH_PX = 440;

function useTaskPanels({ taskId, sessionId, isPassthrough }: TaskThreadPanelsProps) {
  const { isMobile } = useResponsiveBreakpoint();
  const presentation: PluginPresentation = isMobile ? "mobile" : "desktop";
  let sessionKind: PluginSessionKind = null;
  if (sessionId) sessionKind = isPassthrough ? "passthrough" : "managed";
  return {
    isMobile,
    presentation,
    entries: usePanelEntries(taskId, sessionId, sessionKind, presentation),
  };
}

/** Lists the task tools and canvases that are not part of the conversation. */
export function TaskThreadPanelsMenu({
  workspaceId,
  ...props
}: TaskThreadPanelsProps & { workspaceId: string }) {
  const { t } = useTranslation();
  const canvases = useTaskCanvases(props.taskId, workspaceId);
  const { entries } = useTaskPanels(props);
  const openPanel = useTaskThreadPanelStore((state) => state.openPanel);
  return (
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
      <DropdownMenuContent align="end" className="max-w-72">
        {entries.map((entry) => (
          <DropdownMenuItem
            key={entry.id}
            className="cursor-pointer [@media(pointer:coarse)]:min-h-11"
            onSelect={() => openPanel(props.taskId, entry.id)}
            data-testid={`task-thread-panel-${entry.id}`}
          >
            {entry.title}
          </DropdownMenuItem>
        ))}
        {canvases.length > 0 && <DropdownMenuSeparator />}
        {canvases.map((canvas) => (
          <DropdownMenuItem
            key={canvas.id}
            asChild
            className="cursor-pointer [@media(pointer:coarse)]:min-h-11"
          >
            <Link href={canvasHref(canvas.id)} data-testid={`task-thread-canvas-${canvas.id}`}>
              <IconLayoutGrid className="size-4" aria-hidden="true" />
              <span className="truncate">{canvas.title}</span>
            </Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * The thread with its open task panel. On desktop the panel sits beside the
 * thread, so the conversation stays usable while a plan is open; on a phone it
 * is a sheet over it.
 */
export function TaskThreadPanelHost({
  children,
  ...props
}: TaskThreadPanelsProps & { children: ReactNode }) {
  const { t } = useTranslation();
  const { taskId, sessionId } = props;
  const { isMobile, presentation, entries } = useTaskPanels(props);
  const openId = useTaskThreadPanelStore((state) => state.openPanelByTaskId[taskId] ?? null);
  const closePanel = useTaskThreadPanelStore((state) => state.closePanel);
  const { widthPx, updateWidth } = useSidePanelWidth(
    PANEL_WIDTH_STORAGE_KEY,
    PANEL_DEFAULT_WIDTH_PX,
  );
  const open = entries.find((entry) => entry.id === openId) ?? null;
  const close = () => closePanel(taskId);
  const body = open && (
    <PanelBody
      entry={open}
      taskId={taskId}
      sessionId={sessionId}
      presentation={presentation}
      onClose={close}
    />
  );
  return (
    <>
      <RightSidePanel
        open={open !== null && !isMobile}
        onClose={close}
        widthPx={widthPx}
        onWidthChange={updateWidth}
        backdropLabel={t("common:close")}
        mainSizing="fluid"
        closeOnEscape
        panelTestId={PANEL_TEST_ID}
        main={children}
      >
        <section aria-label={open?.title} className="flex h-full min-h-0 flex-col">
          <header className="flex items-center justify-between gap-2 border-b border-border/70 py-2 pr-2 pl-4">
            <h2 className="min-w-0 truncate text-sm font-medium">{open?.title}</h2>
            <PanelCloseButton testId={PANEL_TEST_ID} onClose={close} />
          </header>
          <div className="flex min-h-0 flex-1 flex-col overflow-auto p-2">{body}</div>
        </section>
      </RightSidePanel>
      <InPlaceSheet
        open={open !== null && isMobile}
        onClose={close}
        title={open?.title}
        testId={PANEL_TEST_ID}
      >
        {body}
      </InPlaceSheet>
    </>
  );
}
