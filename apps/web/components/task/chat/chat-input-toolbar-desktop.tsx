"use client";

import { ModelSelector } from "@/components/task/model-selector";
import type { ContextFile } from "@/lib/state/context-files-store";
import type { SHORTCUTS } from "@/lib/keyboard/constants";
import { ChatInputPluginActions } from "./chat-input-plugin-actions";
import { type ChatInputToolbarProps } from "./chat-input-toolbar";
import { AttachFilesButton, SubmitButton } from "./chat-input-toolbar-primitives";
import { ComposerOptionsMenu } from "./composer-options-menu";
import { ImplementPlanButton } from "./implement-plan-button";

type DesktopToolbarProps = ChatInputToolbarProps & {
  planModeAvailable: boolean;
  mcpServers: string[];
  submitShortcut: (typeof SHORTCUTS)[keyof typeof SHORTCUTS];
  contextCount: number;
  contextPopoverOpen: boolean;
  planContextEnabled: boolean;
  contextFiles: ContextFile[];
  isEnhancingPrompt: boolean;
  isUtilityConfigured: boolean;
  hideAgentControls: boolean;
  hidePlanMode: boolean;
};

function DesktopToolbarRight(props: DesktopToolbarProps) {
  return (
    <div className="flex shrink-0 items-center gap-1">
      {props.planModeEnabled && !props.isAgentBusy && props.onImplementPlan && (
        <ImplementPlanButton
          onClick={props.onImplementPlan}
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
          presentation="desktop"
          disabled={props.isDisabled}
          submittable={!props.isDisabled && (props.hasContent ?? false)}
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
        presentation="desktop"
        hasContent={props.hasContent ?? false}
        isDisabled={props.isDisabled}
        submitDisabledReason={props.submitDisabledReason}
        isSending={props.isSending}
        planModeEnabled={props.planModeEnabled}
        onCancel={props.onCancel}
        onSubmit={props.onSubmit}
        submitShortcut={props.submitShortcut}
      />
    </div>
  );
}

/**
 * Slim desktop composer toolbar: exposes at most 4 default visible controls
 * (Attach, Model selector, Options popover, and Send/Stop).
 */
export function DesktopChatInputToolbar(props: DesktopToolbarProps) {
  const showOptions = !props.hideAgentControls || !props.hidePlanMode || props.contextCount > 0;

  return (
    <div
      data-testid="chat-input-toolbar"
      className="hidden items-center gap-1 border-t border-border px-1.5 py-1 md:flex"
    >
      <div className="flex min-w-0 items-center gap-1">
        {props.onAttachFiles && <AttachFilesButton onClick={props.onAttachFiles} />}
        {!props.hideAgentControls && (
          <div data-testid="toolbar-item-model">
            <ModelSelector sessionId={props.sessionId} showAgentIcon />
          </div>
        )}
        {showOptions && (
          <ComposerOptionsMenu
            sessionId={props.sessionId}
            detailActive={props.detailActive ?? true}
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
            onContextPopoverOpenChange={props.onContextPopoverOpenChange ?? (() => {})}
            planContextEnabled={props.planContextEnabled}
            contextFiles={props.contextFiles}
            onToggleFile={props.onToggleFile ?? (() => {})}
            isAgentBusy={props.isAgentBusy}
            onEnhancePrompt={props.onEnhancePrompt}
            isEnhancingPrompt={props.isEnhancingPrompt}
            isUtilityConfigured={props.isUtilityConfigured}
            presentation="desktop"
          />
        )}
      </div>

      <div className="flex-1" />

      <DesktopToolbarRight {...props} />
    </div>
  );
}
