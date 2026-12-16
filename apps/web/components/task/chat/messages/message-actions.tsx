"use client";

import { useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  IconCheck,
  IconCopy,
  IconCode,
  IconChevronLeft,
  IconChevronRight,
  IconDots,
  IconEyeCode,
  IconHourglass,
  IconInfoCircle,
  IconStar,
  IconGitFork,
} from "@tabler/icons-react";
import { cn } from "@/lib/utils";
import { MessageTimestamp } from "./message-timestamp";
import { formatPromptDuration, messageTurnDurationSeconds } from "@/lib/turn-duration";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { useAppStore } from "@/components/state-provider";
import type { AppState } from "@/lib/state/app-state-types";
import type { Message, Turn } from "@/lib/types/http";
import {
  buildMessageDebugEntries,
  hasMessageDebugMetadata,
} from "@/components/task/chat/messages/message-debug-metadata";
import { formatMessageSessionConfig } from "@/components/task/chat/messages/message-session-config";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@kandev/ui/dialog";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@kandev/ui/drawer";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@kandev/ui/dropdown-menu";
import { useTouchDrawer } from "@/hooks/use-compact-task-chrome";
import { useTranslation } from "react-i18next";
import { Button } from "@kandev/ui/button";
import { forkConversation } from "@/lib/services/session-launch-service";
import { generateUUID } from "@/lib/uuid";

const ACTION_BUTTON_SIZE =
  "inline-flex size-6 items-center justify-center p-1 max-md:size-11 max-md:p-2.5 pointer-coarse:size-11 pointer-coarse:p-2.5";
const ACTION_BUTTON_HOVER =
  "hover:bg-muted rounded cursor-pointer text-muted-foreground hover:text-foreground";
const ACTION_BUTTON_TRANSITION = "transition-colors duration-200";
const MENU_ITEM_TOUCH = "min-h-7 cursor-pointer max-md:min-h-11 pointer-coarse:min-h-11";
const FORK_CONVERSATION_LABEL = "task:forkConversation";
// The JS value `null`, rendered verbatim in the debug-metadata dialog. Not copy.
const NULL_LITERAL = "null";

type MessageActionsProps = {
  message: Message;
  showCopy?: boolean;
  showTimestamp?: boolean;
  showRawToggle?: boolean;
  hasHiddenPrompts?: boolean;
  showNavigation?: boolean;
  showModel?: boolean;
  isRawView?: boolean;
  onToggleRaw?: () => void;
  onNavigatePrev?: () => void;
  onNavigateNext?: () => void;
  hasPrev?: boolean;
  hasNext?: boolean;
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
};

function CopyButton({ copied, onCopy }: { copied: boolean; onCopy: () => void }) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      onClick={onCopy}
      className={cn(
        ACTION_BUTTON_SIZE,
        ACTION_BUTTON_HOVER,
        ACTION_BUTTON_TRANSITION,
        copied && "text-[var(--done,var(--primary))]",
      )}
      title={t("task:copyMessage")}
      aria-label={t("task:copyMessageToClipboard")}
    >
      {copied ? <IconCheck className="size-3.5" /> : <IconCopy className="size-3.5" />}
    </button>
  );
}

function NavigationButtons({
  hasPrev,
  hasNext,
  onNavigatePrev,
  onNavigateNext,
}: {
  hasPrev: boolean;
  hasNext: boolean;
  onNavigatePrev?: () => void;
  onNavigateNext?: () => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <button
        onClick={onNavigatePrev}
        disabled={!hasPrev}
        className={cn(
          ACTION_BUTTON_SIZE,
          ACTION_BUTTON_HOVER,
          ACTION_BUTTON_TRANSITION,
          "disabled:opacity-30 disabled:cursor-not-allowed",
        )}
        title={t("task:previousMessage")}
        aria-label={t("task:goToPreviousMessage")}
      >
        <IconChevronLeft className="h-full w-full" />
      </button>
      <button
        onClick={onNavigateNext}
        disabled={!hasNext}
        className={cn(
          ACTION_BUTTON_SIZE,
          ACTION_BUTTON_HOVER,
          ACTION_BUTTON_TRANSITION,
          "disabled:opacity-30 disabled:cursor-not-allowed",
        )}
        title={t("task:nextMessage")}
        aria-label={t("task:goToNextMessage")}
      >
        <IconChevronRight className="h-full w-full" />
      </button>
    </>
  );
}

function MetadataValue({ value }: { value: unknown }) {
  if (value == null) return <span className="text-muted-foreground">{NULL_LITERAL}</span>;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return <span className="font-mono text-muted-foreground">{String(value)}</span>;
  }
  return (
    <pre className="max-h-[48vh] overflow-auto rounded border bg-background p-3 text-[11px] leading-relaxed">
      {JSON.stringify(value, null, 2)}
    </pre>
  );
}

/**
 * Debug dialog exposing a message's persisted and turn-derived metadata. The
 * entries area is a keyboard-focusable scroll region so long fields (e.g.
 * `turn_metadata`) stay reachable on every input modality.
 */
function MessageDebugDialog({
  message,
  turn,
  usageMultiplier,
  open,
  onOpenChange,
}: {
  message: Message;
  turn: Turn | null;
  usageMultiplier?: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const context = { usageMultiplier };
  if (!hasMessageDebugMetadata(message, turn, context)) return null;
  const entries = buildMessageDebugEntries(message, turn, context);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85vh] flex-col overflow-hidden sm:max-w-2xl">
        <DialogHeader className="shrink-0">
          <DialogTitle>{t("task:messageMetadataTitle")}</DialogTitle>
        </DialogHeader>
        <div
          role="region"
          aria-label={t("task:messageMetadataEntries")}
          tabIndex={0}
          className="grid min-h-0 flex-1 gap-3 overflow-auto pr-1 outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
        >
          {Object.entries(entries).map(([key, value]) => (
            <div key={key} className="grid gap-1">
              <div className="font-mono text-xs uppercase text-muted-foreground">{key}</div>
              <MetadataValue value={value} />
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Selects the message turn and its model-specific usage multiplier. */
function findMessageTurn(state: AppState, message: Message): Turn | null {
  const sessionId = message.session_id;
  const turnId = message.turn_id;
  if (!sessionId || !turnId) return null;
  return state.turns.bySession[sessionId]?.find((item) => item.id === turnId) ?? null;
}

function resolveMessageModelId(
  message: Message,
  turn: Turn | null,
  modelId?: string,
): string | undefined {
  return (message.metadata?.model ?? turn?.metadata?.model ?? modelId) as string | undefined;
}

function getMessageUsageMultiplier(
  state: AppState,
  sessionId: string,
  modelId: string | undefined,
) {
  return (
    state.sessionModels.bySessionId[sessionId]?.models.find((model) => model.modelId === modelId)
      ?.usageMultiplier ?? null
  );
}

function selectMessageTurnAndUsage(state: AppState, message: Message) {
  const sessionId = message.session_id ?? "";
  const turn = findMessageTurn(state, message);
  const currentModelId = state.sessionModels.bySessionId[sessionId]?.currentModelId;
  const modelId = resolveMessageModelId(message, turn, currentModelId);
  return {
    turn,
    usageMultiplier: getMessageUsageMultiplier(state, sessionId, modelId),
    nativeCodexForkEnabled: state.features?.codexAppServer ?? false,
  };
}

function useMessageTurnAndUsage(message: Message): {
  turn: Turn | null;
  usageMultiplier: string | null;
  nativeCodexForkEnabled: boolean;
} {
  return useAppStore(useShallow((state) => selectMessageTurnAndUsage(state, message)));
}

function ForkConversationDialog({
  message,
  turn,
  open,
  onOpenChange,
}: {
  message: Message;
  turn: Turn;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const usesTouchDrawer = useTouchDrawer();
  const setActiveSession = useAppStore((state) => state.setActiveSession);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const requestId = useRef<string | null>(null);

  const handleFork = async () => {
    if (!message.session_id || !message.task_id || !turn.completed_at || pending) return;
    requestId.current ??= generateUUID();
    setPending(true);
    setFailed(false);
    try {
      const response = await forkConversation({
        task_id: message.task_id,
        session_id: message.session_id,
        turn_id: turn.id,
        request_id: requestId.current,
      });
      setActiveSession(response.task_id, response.session_id);
      requestId.current = null;
      onOpenChange(false);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  };

  const confirmationActions = (
    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <Button
        variant="outline"
        onClick={() => onOpenChange(false)}
        disabled={pending}
        className="max-md:min-h-11 pointer-coarse:min-h-11"
      >
        {t("common:cancel")}
      </Button>
      <Button
        onClick={() => void handleFork()}
        disabled={pending}
        className="max-md:min-h-11 pointer-coarse:min-h-11"
        data-testid="fork-conversation-confirm"
      >
        {t("task:forkConversationConfirm")}
      </Button>
    </div>
  );

  return usesTouchDrawer ? (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent>
        <DrawerHeader>
          <DrawerTitle>{t(FORK_CONVERSATION_LABEL)}</DrawerTitle>
          <DrawerDescription>{t("task:forkConversationSharedFiles")}</DrawerDescription>
        </DrawerHeader>
        <div className="px-4 pb-4 pb-safe">
          {failed && (
            <p role="alert" className="mb-3 text-sm text-destructive">
              {t("task:forkConversationFailed")}
            </p>
          )}
          {confirmationActions}
        </div>
      </DrawerContent>
    </Drawer>
  ) : (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t(FORK_CONVERSATION_LABEL)}</DialogTitle>
          <DialogDescription>{t("task:forkConversationSharedFiles")}</DialogDescription>
        </DialogHeader>
        {failed && (
          <p role="alert" className="text-sm text-destructive">
            {t("task:forkConversationFailed")}
          </p>
        )}
        <DialogFooter>{confirmationActions}</DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function MessageMoreMetaFooter({ metaFooter }: { metaFooter: string | null }) {
  if (!metaFooter) return null;
  return (
    <>
      <DropdownMenuSeparator />
      <DropdownMenuLabel
        data-testid="message-more-meta"
        className="flex items-center gap-1.5 text-xs font-normal text-muted-foreground"
      >
        <IconHourglass className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="truncate">{metaFooter}</span>
      </DropdownMenuLabel>
    </>
  );
}

function MessageMoreMenu({
  hasMetadata,
  canFork,
  showRawToggle,
  isRawView,
  hasHiddenPrompts,
  onToggleRaw,
  isFavorite,
  onToggleFavorite,
  onOpenMetadata,
  onOpenFork,
  metaFooter,
}: {
  hasMetadata: boolean;
  canFork: boolean;
  showRawToggle: boolean;
  isRawView: boolean;
  hasHiddenPrompts: boolean;
  onToggleRaw?: () => void;
  isFavorite: boolean;
  onToggleFavorite?: () => void;
  onOpenMetadata: () => void;
  onOpenFork: () => void;
  metaFooter: string | null;
}) {
  const { t } = useTranslation();
  const canToggleRaw = Boolean(showRawToggle && onToggleRaw);
  const hasAnyItem = Boolean(
    onToggleFavorite || canToggleRaw || hasMetadata || canFork || metaFooter,
  );
  if (!hasAnyItem) return null;
  const RawIcon = hasHiddenPrompts ? IconEyeCode : IconCode;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={t("task:messageMoreActions")}
          title={t("task:messageMoreActions")}
          data-testid="message-more-actions"
          className={cn(ACTION_BUTTON_SIZE, ACTION_BUTTON_HOVER, ACTION_BUTTON_TRANSITION)}
        >
          <IconDots className="size-3.5" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-52">
        {onToggleFavorite && (
          <DropdownMenuItem className={MENU_ITEM_TOUCH} onSelect={onToggleFavorite}>
            <IconStar className="size-4" aria-hidden="true" />
            {isFavorite ? t("task:removeFromFavorites") : t("task:markAsFavorite")}
          </DropdownMenuItem>
        )}
        {canToggleRaw && (
          <DropdownMenuItem className={MENU_ITEM_TOUCH} onSelect={onToggleRaw}>
            <RawIcon className="size-4" aria-hidden="true" />
            {isRawView ? t("task:showFormatted") : t("task:showRawText")}
          </DropdownMenuItem>
        )}
        {hasMetadata && (
          <DropdownMenuItem
            className={MENU_ITEM_TOUCH}
            data-testid="message-metadata-menu-item"
            onSelect={onOpenMetadata}
          >
            <IconInfoCircle className="size-4" aria-hidden="true" />
            {t("task:messageMetadata")}
          </DropdownMenuItem>
        )}
        {canFork && (
          <DropdownMenuItem
            className={MENU_ITEM_TOUCH}
            data-testid="fork-conversation-trigger"
            onSelect={onOpenFork}
          >
            <IconGitFork className="size-4" aria-hidden="true" />
            {t(FORK_CONVERSATION_LABEL)}
          </DropdownMenuItem>
        )}
        <MessageMoreMetaFooter metaFooter={metaFooter} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

type ResolvedMessageActionsProps = {
  message: Message;
  showCopy: boolean;
  showTimestamp: boolean;
  showRawToggle: boolean;
  hasHiddenPrompts: boolean;
  showNavigation: boolean;
  showModel: boolean;
  isRawView: boolean;
  onToggleRaw?: () => void;
  onNavigatePrev?: () => void;
  onNavigateNext?: () => void;
  hasPrev: boolean;
  hasNext: boolean;
  isFavorite: boolean;
  onToggleFavorite?: () => void;
};

/**
 * Resolves optional action props before rendering to keep JSX complexity low.
 */
function resolveMessageActionsProps(props: MessageActionsProps): ResolvedMessageActionsProps {
  return {
    message: props.message,
    showCopy: props.showCopy ?? true,
    showTimestamp: props.showTimestamp ?? true,
    showRawToggle: props.showRawToggle ?? true,
    hasHiddenPrompts: props.hasHiddenPrompts ?? false,
    showNavigation: props.showNavigation ?? false,
    showModel: props.showModel ?? false,
    isRawView: props.isRawView ?? false,
    onToggleRaw: props.onToggleRaw,
    onNavigatePrev: props.onNavigatePrev,
    onNavigateNext: props.onNavigateNext,
    hasPrev: props.hasPrev ?? false,
    hasNext: props.hasNext ?? false,
    isFavorite: props.isFavorite ?? false,
    onToggleFavorite: props.onToggleFavorite,
  };
}

function buildMessageMetaFooter(
  message: Message,
  turn: Turn | null,
  showModel: boolean,
  t: ReturnType<typeof useTranslation>["t"],
): string | null {
  const durationSeconds = messageTurnDurationSeconds(message, turn);
  const sessionConfigText = formatMessageSessionConfig(message.metadata, turn?.metadata);
  const durationLabel =
    durationSeconds !== null
      ? formatPromptDuration(durationSeconds, {
          s: t("task:durationUnitSeconds"),
          m: t("task:durationUnitMinutes"),
          h: t("task:durationUnitHours"),
        })
      : null;
  const metaParts = [showModel ? sessionConfigText : null, durationLabel].filter(Boolean);
  return metaParts.length > 0 ? metaParts.join(" · ") : null;
}

function canForkMessageTurn(
  nativeCodexForkEnabled: boolean,
  message: Message,
  turn: Turn | null,
): boolean {
  return Boolean(
    nativeCodexForkEnabled &&
    message.author_type === "agent" &&
    turn?.completed_at &&
    turn.metadata?.agent_type === "codex-app-server",
  );
}

/** Renders trimmed message actions: Copy, compact timestamp, and More menu. */
export function MessageActions(props: MessageActionsProps) {
  const resolved = resolveMessageActionsProps(props);
  const { message } = resolved;
  const { t } = useTranslation();
  const { copied, copy } = useCopyToClipboard();
  const { turn, usageMultiplier, nativeCodexForkEnabled } = useMessageTurnAndUsage(message);
  const usesTouchDrawer = useTouchDrawer();
  const [metadataOpen, setMetadataOpen] = useState(false);
  const [forkOpen, setForkOpen] = useState(false);

  const metaFooter = buildMessageMetaFooter(message, turn, resolved.showModel, t);
  const hasMetadata = hasMessageDebugMetadata(message, turn, { usageMultiplier });
  const canFork = canForkMessageTurn(nativeCodexForkEnabled, message, turn);
  const actionRowVisibility = usesTouchDrawer
    ? "opacity-100"
    : "opacity-100 md:opacity-0 md:group-hover:opacity-100";

  return (
    <div
      className={cn(
        "mt-1.5 flex items-center gap-1.5 transition-opacity focus-within:opacity-100",
        actionRowVisibility,
      )}
    >
      {resolved.showCopy && (
        <CopyButton copied={copied} onCopy={() => void copy(message.content)} />
      )}
      {resolved.showNavigation && (
        <NavigationButtons
          hasPrev={resolved.hasPrev}
          hasNext={resolved.hasNext}
          onNavigatePrev={resolved.onNavigatePrev}
          onNavigateNext={resolved.onNavigateNext}
        />
      )}
      {resolved.showTimestamp && <MessageTimestamp createdAt={message.created_at} />}
      <MessageMoreMenu
        hasMetadata={hasMetadata}
        canFork={canFork}
        showRawToggle={resolved.showRawToggle}
        isRawView={resolved.isRawView}
        hasHiddenPrompts={resolved.hasHiddenPrompts}
        onToggleRaw={resolved.onToggleRaw}
        isFavorite={resolved.isFavorite}
        onToggleFavorite={resolved.onToggleFavorite}
        onOpenMetadata={() => setMetadataOpen(true)}
        onOpenFork={() => setForkOpen(true)}
        metaFooter={metaFooter}
      />
      <MessageDebugDialog
        message={message}
        turn={turn}
        usageMultiplier={usageMultiplier}
        open={metadataOpen}
        onOpenChange={setMetadataOpen}
      />
      {canFork && turn && (
        <ForkConversationDialog
          message={message}
          turn={turn}
          open={forkOpen}
          onOpenChange={setForkOpen}
        />
      )}
    </div>
  );
}
