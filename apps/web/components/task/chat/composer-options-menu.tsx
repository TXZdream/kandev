"use client";

import { useState } from "react";
import { IconAdjustmentsHorizontal, IconAt, IconX } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { Button } from "@kandev/ui/button";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle, DrawerTrigger } from "@kandev/ui/drawer";
import { Popover, PopoverContent, PopoverTrigger } from "@kandev/ui/popover";
import { EnhancePromptButton } from "@/components/enhance-prompt-button";
import { ModeSelector } from "@/components/task/mode-selector";
import { TokenUsageDisplay } from "@/components/task/chat/token-usage-display";
import { useTouchDrawer } from "@/hooks/use-compact-task-chrome";
import { useResponsiveBreakpoint } from "@/hooks/use-responsive-breakpoint";
import type { TaskSessionMCPSelection } from "@/hooks/domains/session/use-task-session-mcp-selection";
import type { ContextFile } from "@/lib/state/context-files-store";
import type { MCPAttachmentHistory } from "@/lib/state/slices/session-runtime/types";
import { cn } from "@/lib/utils";
import { ContextPopover } from "./context-popover";
import { McpIndicator } from "./mcp-explorer/mcp-indicator";
import { PlanToggleButton } from "./chat-input-toolbar-primitives";
import { ResetContextButton } from "./reset-context-button";

const COMPOSER_OPTIONS_KEY = "task:composerOptions";

export type ComposerOptionsMenuProps = {
  sessionId: string | null;
  detailActive: boolean;
  hideAgentControls: boolean;
  hidePlanMode: boolean;
  planModeEnabled: boolean;
  planModeAvailable: boolean;
  onPlanModeChange: (enabled: boolean) => void;
  mcpServers: string[];
  mcpAttachmentHistory?: MCPAttachmentHistory;
  mcpSelection?: TaskSessionMCPSelection | null;
  contextCount: number;
  contextPopoverOpen: boolean;
  onContextPopoverOpenChange: (open: boolean) => void;
  planContextEnabled: boolean;
  contextFiles: ContextFile[];
  onToggleFile: (file: ContextFile) => void;
  isAgentBusy: boolean;
  onEnhancePrompt?: () => void;
  isEnhancingPrompt: boolean;
  isUtilityConfigured: boolean;
  presentation?: "desktop" | "mobile";
  onResetConfirmationOpenChange?: (open: boolean) => void;
};

function OptionRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-8 items-center justify-between gap-2 px-1 py-1 max-md:min-h-11 pointer-coarse:min-h-11">
      <span className="text-xs text-muted-foreground">{label}</span>
      <div className="flex shrink-0 items-center">{children}</div>
    </div>
  );
}

function ComposerOptionsBody(props: ComposerOptionsMenuProps & { isTouch: boolean }) {
  const { t } = useTranslation();
  const presentation = props.isTouch ? "mobile" : "desktop";

  return (
    <div className="flex flex-col gap-1 divide-y divide-border/50 text-xs">
      <div className="flex flex-col gap-0.5 py-1">
        {!props.hideAgentControls && (
          <OptionRow label={t("common:mode")}>
            <div data-testid="toolbar-item-mode">
              <ModeSelector sessionId={props.sessionId} />
            </div>
          </OptionRow>
        )}
        {!props.hidePlanMode && (
          <OptionRow label={t("task:planMode")}>
            <PlanToggleButton
              planModeEnabled={props.planModeEnabled}
              planModeAvailable={props.planModeAvailable}
              onPlanModeChange={props.onPlanModeChange}
              presentation={presentation}
            />
          </OptionRow>
        )}
        {!props.hideAgentControls && (
          <OptionRow label={t("task:mcpServers")}>
            <div data-testid="toolbar-item-mcp">
              <McpIndicator
                mcpServers={props.mcpServers}
                attachmentHistory={props.mcpAttachmentHistory}
                selection={props.mcpSelection}
              />
            </div>
          </OptionRow>
        )}
        <OptionRow label={t("task:sessionContext")}>
          <div data-testid="toolbar-item-context">
            <ContextPopover
              open={props.contextPopoverOpen}
              onOpenChange={props.onContextPopoverOpenChange}
              trigger={
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className={cn(
                    "relative cursor-pointer gap-1 px-2 hover:bg-muted/40",
                    props.isTouch ? "min-h-11 min-w-11" : "h-7",
                  )}
                  data-testid="chat-context-button"
                  aria-label={t("task:sessionContext")}
                >
                  <IconAt className="size-4" aria-hidden="true" />
                  {props.contextCount > 0 && (
                    <span className="text-xs font-medium tabular-nums">{props.contextCount}</span>
                  )}
                </Button>
              }
              sessionId={props.sessionId}
              planContextEnabled={props.planContextEnabled}
              contextFiles={props.contextFiles}
              onToggleFile={props.onToggleFile}
            />
          </div>
        </OptionRow>
        {!props.hideAgentControls && !props.isAgentBusy && (
          <OptionRow label={t("common:enhancePromptWithAi")}>
            <div data-testid="toolbar-item-enhance">
              <EnhancePromptButton
                onClick={props.onEnhancePrompt ?? (() => {})}
                isLoading={props.isEnhancingPrompt}
                isConfigured={props.isUtilityConfigured}
              />
            </div>
          </OptionRow>
        )}
        {!props.hideAgentControls && props.sessionId && !props.isAgentBusy && (
          <OptionRow label={t("task:resetContext")}>
            <div data-testid="toolbar-item-reset-context">
              <ResetContextButton
                sessionId={props.sessionId}
                presentation={presentation}
                onConfirmationOpenChange={props.onResetConfirmationOpenChange}
              />
            </div>
          </OptionRow>
        )}
      </div>
      <div
        className="flex items-center justify-between gap-2 pt-1.5"
        data-testid="composer-options-usage"
      >
        <span className="text-xs text-muted-foreground">{t("task:conversationUsage.open")}</span>
        <TokenUsageDisplay sessionId={props.sessionId} detailActive={props.detailActive} />
      </div>
    </div>
  );
}

/**
 * Houses secondary composer settings (Mode, Plan, MCP, Context, Enhance,
 * Reset context, and unified Usage) in a Popover on desktop and an inset
 * bottom Drawer on phones/coarse pointers.
 */
export function ComposerOptionsMenu(props: ComposerOptionsMenuProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const { isMobile } = useResponsiveBreakpoint();
  const usesTouchDrawer = useTouchDrawer();
  const isTouch = props.presentation === "mobile" || isMobile || usesTouchDrawer;

  const optionsLabel = t(COMPOSER_OPTIONS_KEY);
  const trigger = (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      aria-label={optionsLabel}
      title={optionsLabel}
      aria-expanded={open}
      data-testid="composer-options-trigger"
      className={cn(
        "relative cursor-pointer gap-1 px-2 text-xs text-muted-foreground hover:bg-muted/40 hover:text-foreground",
        isTouch ? "min-h-11 min-w-11" : "h-7",
      )}
    >
      <IconAdjustmentsHorizontal className="size-4 shrink-0" aria-hidden="true" />
      <span className="max-sm:sr-only">{optionsLabel}</span>
      {props.contextCount > 0 && (
        <span className="ml-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-muted px-1 text-[10px] font-medium text-foreground">
          {props.contextCount}
        </span>
      )}
    </Button>
  );

  if (isTouch) {
    return (
      <Drawer open={open} onOpenChange={setOpen}>
        <DrawerTrigger asChild>{trigger}</DrawerTrigger>
        <DrawerContent
          data-testid="composer-options-drawer"
          className="flex max-h-[80dvh] flex-col overflow-hidden pb-safe"
        >
          <DrawerHeader className="flex shrink-0 flex-row items-center justify-between border-b px-4 py-2 text-left">
            <DrawerTitle className="text-sm font-semibold">{optionsLabel}</DrawerTitle>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t("common:close")}
              className="size-11 shrink-0 cursor-pointer"
              onClick={() => setOpen(false)}
            >
              <IconX className="size-4" aria-hidden="true" />
            </Button>
          </DrawerHeader>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-2">
            <ComposerOptionsBody {...props} isTouch />
          </div>
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        align="start"
        side="top"
        data-testid="composer-options-popover"
        className="w-72 p-3"
      >
        <ComposerOptionsBody {...props} isTouch={false} />
      </PopoverContent>
    </Popover>
  );
}
