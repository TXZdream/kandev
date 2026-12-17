"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
import type { ChangeEvent, KeyboardEvent } from "react";
import { IconDots, IconSparkles, IconTrash, IconX } from "@tabler/icons-react";
import { TaskUnreadDot } from "@/components/task/task-unread-dot";
import { useTranslation } from "react-i18next";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@kandev/ui/context-menu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@kandev/ui/dropdown-menu";
import { GridSpinner } from "@/components/grid-spinner";
import { useInlineEditFocus } from "@/hooks/use-inline-edit-focus";
import type { QuickChatSessionKind } from "@/lib/state/slices/ui/types";
import { cn } from "@/lib/utils";

const ROW_TOUCH = "max-md:min-h-11 pointer-coarse:min-h-11";
const ICON_TOUCH = "size-7 max-md:size-11 pointer-coarse:size-11";
const MENU_ITEM_CLASS = "min-h-7 cursor-pointer max-md:min-h-11 pointer-coarse:min-h-11";

type RenameState = {
  isEditing: boolean;
  draft: string;
  inputRef: React.RefObject<HTMLInputElement | null>;
  containerRef: React.RefObject<HTMLDivElement | null>;
  startEdit: () => void;
  onBlur: (event: React.FocusEvent<HTMLInputElement>) => void;
  onDraftChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
};

function useHistoryRowRename(
  name: string,
  isRenameable: boolean,
  onRename: (nextName: string) => void,
): RenameState {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(name);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const editResultRef = useRef<"open" | "committed" | "cancelled">("open");

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  const commit = useCallback(() => {
    if (editResultRef.current !== "open") return;
    editResultRef.current = "committed";
    const trimmed = draft.trim();
    if (trimmed && trimmed !== name) onRename(trimmed);
    setIsEditing(false);
  }, [draft, name, onRename]);

  const cancel = useCallback(() => {
    if (editResultRef.current !== "open") return;
    editResultRef.current = "cancelled";
    setDraft(name);
    setIsEditing(false);
  }, [name]);

  const startEdit = useCallback(() => {
    if (!isRenameable) return;
    editResultRef.current = "open";
    setDraft(name);
    setIsEditing(true);
  }, [isRenameable, name]);

  const { onBlur, cancelPendingBlur } = useInlineEditFocus({
    active: isEditing,
    inputRef,
    containerRef,
    onLeave: commit,
  });

  const onDraftChange = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    setDraft(event.target.value);
  }, []);

  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLInputElement>) => {
      if (event.nativeEvent.isComposing) return;
      if (event.key === "Enter") {
        event.preventDefault();
        cancelPendingBlur();
        commit();
      } else if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        cancelPendingBlur();
        cancel();
      }
    },
    [cancel, cancelPendingBlur, commit],
  );

  return { isEditing, draft, inputRef, containerRef, startEdit, onBlur, onDraftChange, onKeyDown };
}

function PersistedRowMenu({
  name,
  onRename,
  onDelete,
}: {
  name: string;
  onRename: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={t("chat:quickChatTabActions", { name })}
          title={t("chat:quickChatTabActions", { name })}
          data-testid="quick-chat-row-actions"
          className={cn(
            "flex shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted-foreground opacity-70 transition-opacity hover:bg-accent hover:text-foreground hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            ICON_TOUCH,
          )}
        >
          <IconDots className="size-4" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuItem className={MENU_ITEM_CLASS} onSelect={onRename}>
          {t("common:rename")}
        </DropdownMenuItem>
        <DropdownMenuItem
          variant="destructive"
          className={MENU_ITEM_CLASS}
          data-testid="quick-chat-row-delete"
          onSelect={onDelete}
        >
          <IconTrash className="size-4" aria-hidden="true" />
          {t("chat:delete")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function HistoryRowTrailingAction({
  isSetup,
  name,
  onRename,
  onDeleteOrDiscard,
}: {
  isSetup: boolean;
  name: string;
  onRename: () => void;
  onDeleteOrDiscard: () => void;
}) {
  const { t } = useTranslation();
  if (isSetup) {
    return (
      <button
        type="button"
        aria-label={t("chat:discardDraftChat", { name })}
        title={t("chat:discardDraftChat", { name })}
        data-testid="quick-chat-discard-setup"
        className={cn(
          "flex shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted-foreground opacity-70 hover:bg-accent hover:text-foreground hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          ICON_TOUCH,
        )}
        onClick={onDeleteOrDiscard}
      >
        <IconX className="size-3.5" aria-hidden="true" />
      </button>
    );
  }
  return <PersistedRowMenu name={name} onRename={onRename} onDelete={onDeleteOrDiscard} />;
}

export type QuickChatHistoryRowProps = {
  name: string;
  isActive: boolean;
  isSetup: boolean;
  isWorking?: boolean;
  unseen?: boolean;
  kind?: QuickChatSessionKind;
  tabReference?: string;
  onActivate: () => void;
  onDeleteOrDiscard: () => void;
  onRename: (name: string) => void;
};

export const QuickChatHistoryRow = memo(function QuickChatHistoryRow({
  name,
  isActive,
  isSetup,
  isWorking = false,
  unseen,
  kind = "chat",
  tabReference,
  onActivate,
  onDeleteOrDiscard,
  onRename,
}: QuickChatHistoryRowProps) {
  const { t } = useTranslation();
  const isRenameable = !isSetup;
  const rename = useHistoryRowRename(name, isRenameable, onRename);

  let rowStateClass = "text-muted-foreground hover:bg-muted/70 hover:text-foreground";
  if (rename.isEditing) {
    rowStateClass = "border border-primary bg-accent/40 text-foreground ring-1 ring-primary/30";
  } else if (isActive) {
    rowStateClass = "bg-background font-medium text-foreground shadow-xs";
  }

  const row = (
    <div
      ref={rename.isEditing ? rename.containerRef : undefined}
      data-testid="quick-chat-history-row"
      data-tab-reference={tabReference}
      data-quick-chat-active={isActive ? "" : undefined}
      className={cn(
        "group flex min-w-0 items-center gap-1 rounded-md px-1 transition-colors",
        rowStateClass,
      )}
    >
      {rename.isEditing ? (
        <input
          ref={rename.inputRef}
          aria-label={t("chat:renameChat")}
          value={rename.draft}
          onChange={rename.onDraftChange}
          onBlur={rename.onBlur}
          onKeyDown={rename.onKeyDown}
          className="h-7 min-w-0 flex-1 rounded bg-transparent px-1.5 text-sm outline-none max-md:h-11 max-md:text-base pointer-coarse:h-11 pointer-coarse:text-base"
        />
      ) : (
        <button
          type="button"
          onClick={onActivate}
          onDoubleClick={rename.startEdit}
          title={isRenameable ? `${name} (${t("chat:doubleClickToRename")})` : name}
          className={cn(
            "flex h-8 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-sm px-1.5 text-left text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring",
            ROW_TOUCH,
          )}
        >
          {unseen && <TaskUnreadDot />}
          {isWorking && <GridSpinner className="size-3 shrink-0 text-muted-foreground" />}
          {kind === "config" && (
            <span role="img" aria-label={t("chat:configurationChat")} className="shrink-0">
              <IconSparkles className="size-3.5" aria-hidden="true" />
            </span>
          )}
          <span data-testid="quick-chat-tab-name" className="min-w-0 flex-1 truncate">
            {name}
          </span>
        </button>
      )}
      {!rename.isEditing && (
        <HistoryRowTrailingAction
          isSetup={isSetup}
          name={name}
          onRename={rename.startEdit}
          onDeleteOrDiscard={onDeleteOrDiscard}
        />
      )}
    </div>
  );

  if (isSetup) return row;

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{row}</ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem className={MENU_ITEM_CLASS} onSelect={rename.startEdit}>
          {t("common:rename")}
        </ContextMenuItem>
        <ContextMenuItem
          variant="destructive"
          className={MENU_ITEM_CLASS}
          onSelect={onDeleteOrDiscard}
        >
          <IconTrash className="size-4" aria-hidden="true" />
          {t("chat:delete")}
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
});
