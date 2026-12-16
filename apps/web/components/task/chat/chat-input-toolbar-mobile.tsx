"use client";

import type { TaskSessionMCPSelection } from "@/hooks/domains/session/use-task-session-mcp-selection";
import { ModelSelector } from "@/components/task/model-selector";
import type { ContextFile } from "@/lib/state/context-files-store";
import type { SHORTCUTS } from "@/lib/keyboard/constants";
import type { MCPAttachmentHistory } from "@/lib/state/slices/session-runtime/types";
import type { PluginComposerCapability } from "@/lib/plugins/types";
import { ChatInputPluginActions } from "./chat-input-plugin-actions";
import { AttachFilesButton, SubmitButton } from "./chat-input-toolbar-primitives";
import { ComposerOptionsMenu } from "./composer-options-menu";
import { ImplementPlanButton } from "./implement-plan-button";

type MobileToolbarProps = {
  planModeEnabled: boolean;
  planModeAvailable: boolean;
  onPlanModeChange: (enabled: boolean) => void;
  hidePlanMode: boolean;
  hideAgentControls: boolean;
  hideSessionsDropdown: boolean;
  mcpServers: string[];
  mcpAttachmentHistory?: MCPAttachmentHistory;
  mcpSelection?: TaskSessionMCPSelection | null;
  sessionId: string | null;
  detailActive: boolean;
  taskId: string | null;
  taskTitle?: string;
  onAttachFiles?: () => void;
  contextPopoverOpen: boolean;
  onContextPopoverOpenChange: (open: boolean) => void;
  contextCount: number;
  planContextEnabled: boolean;
  contextFiles: ContextFile[];
  onToggleFile: (file: ContextFile) => void;
  isAgentBusy: boolean;
  canCancelAgent?: boolean;
  hasContent: boolean;
  onImplementPlan?: (fresh: boolean) => void;
  planActionDisabledReason?: string;
  onEnhancePrompt?: () => void;
  isEnhancingPrompt: boolean;
  isUtilityConfigured: boolean;
  isDisabled: boolean;
  submitDisabledReason?: string;
  isSending: boolean;
  onCancel: () => void | Promise<void>;
  onSubmit: () => void;
  submitShortcut: (typeof SHORTCUTS)[keyof typeof SHORTCUTS];
  composerCapability?: PluginComposerCapability;
  composerSurface?: "task-chat" | "quick-chat";
  presentation?: "desktop" | "mobile";
};

function MobileToolbarRight(props: MobileToolbarProps & { presentation: "desktop" | "mobile" }) {
  return (
    <div className="flex shrink-0 items-center gap-1">
      {props.planModeEnabled && !props.isAgentBusy && props.onImplementPlan && (
        <ImplementPlanButton
          onClick={props.onImplementPlan}
          presentation={props.presentation}
          disabled={Boolean(props.planActionDisabledReason)}
          disabledReason={props.planActionDisabledReason}
        />
      )}
      {!props.hideAgentControls && (
        <ChatInputPluginActions
          sessionId={props.sessionId}
          taskId={props.taskId}
          taskTitle={props.taskTitle}
          surface={props.composerSurface ?? (props.taskId ? "task-chat" : "quick-chat")}
          presentation="mobile"
          disabled={props.isDisabled}
          submittable={!props.isDisabled && props.hasContent}
          disabledReason={props.submitDisabledReason}
          composer={props.composerCapability}
        />
      )}
      <SubmitButton
        isAgentBusy={props.isAgentBusy}
        canCancelAgent={props.canCancelAgent}
        sessionId={props.sessionId}
        taskId={props.taskId}
        taskTitle={props.taskTitle}
        hasContent={props.hasContent}
        isDisabled={props.isDisabled}
        submitDisabledReason={props.submitDisabledReason}
        isSending={props.isSending}
        planModeEnabled={props.planModeEnabled}
        onCancel={props.onCancel}
        onSubmit={props.onSubmit}
        submitShortcut={props.submitShortcut}
        presentation={props.presentation}
      />
    </div>
  );
}

/**
 * Slim mobile composer toolbar with zero horizontal scrolling: exposes at most
 * 4 default controls (Attach, Model selector, Options bottom Drawer, Send/Stop).
 */
export function MobileChatInputToolbar(props: MobileToolbarProps) {
  const presentation = props.presentation ?? "mobile";
  const showOptions = !props.hideAgentControls || !props.hidePlanMode || props.contextCount > 0;

  return (
    <div
      data-testid="mobile-chat-input-toolbar"
      data-legacy-testid="chat-input-toolbar"
      className="flex min-w-0 items-center justify-between gap-1 border-t border-border px-1.5 py-1"
    >
      <div className="flex min-w-0 flex-1 items-center gap-1">
        {props.onAttachFiles && (
          <AttachFilesButton onClick={props.onAttachFiles} presentation={presentation} />
        )}
        {!props.hideAgentControls && (
          <div data-testid="toolbar-item-model" className="min-w-0 max-w-[46vw]">
            <ModelSelector
              showAgentIcon
              sessionId={props.sessionId}
              triggerClassName="max-w-full min-w-0 overflow-hidden"
            />
          </div>
        )}
        {showOptions && (
          <ComposerOptionsMenu
            sessionId={props.sessionId}
            detailActive={props.detailActive}
            hideAgentControls={props.hideAgentControls}
            hidePlanMode={props.hidePlanMode}
            planModeEnabled={props.planModeEnabled}
            planModeAvailable={props.planModeAvailable}
            onPlanModeChange={props.onPlanModeChange}
            mcpServers={props.mcpServers}
            mcpAttachmentHistory={props.mcpAttachmentHistory}
            mcpSelection={props.mcpSelection}
            contextCount={props.contextCount}
            contextPopoverOpen={props.contextPopoverOpen}
            onContextPopoverOpenChange={props.onContextPopoverOpenChange}
            planContextEnabled={props.planContextEnabled}
            contextFiles={props.contextFiles}
            onToggleFile={props.onToggleFile}
            isAgentBusy={props.isAgentBusy}
            onEnhancePrompt={props.onEnhancePrompt}
            isEnhancingPrompt={props.isEnhancingPrompt}
            isUtilityConfigured={props.isUtilityConfigured}
            presentation={presentation}
          />
        )}
      </div>

      <MobileToolbarRight {...props} presentation={presentation} />
    </div>
  );
}
