"use client";

import { useCallback, useMemo, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  type DragEndEvent,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  horizontalListSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Button } from "@kandev/ui/button";
import { useAssistantPresentation } from "@/components/assistant/assistant-panel-host";
import { IconMaximize, IconMinimize, IconPlus, IconX } from "@tabler/icons-react";
import { useAppStore } from "@/components/state-provider";
import { selectQuickChatSessionIsWorking } from "@/lib/state/slices/ui/quick-chat-activity-selectors";
import { isQuickChatSetupSessionId } from "@/lib/state/slices/ui/quick-chat-session";
import type { QuickChatSession } from "@/lib/state/slices/ui/types";
import type { TFunction } from "i18next";
import { cn } from "@/lib/utils";
import { QuickChatTabItem, type QuickChatTabDragProps } from "./quick-chat-tab-item";
import { conversationTabReference } from "./use-quick-chat-tab-order";
import { useActiveQuickChatTabReveal } from "./use-active-quick-chat-tab-reveal";

const DRAG_ACTIVATION_DISTANCE = 8;
const TOUCH_DRAG_DELAY_MS = 250;
const TOUCH_DRAG_TOLERANCE = 5;

function quickChatTabName(t: TFunction, session: QuickChatSession, index: number) {
  if (!isQuickChatSetupSessionId(session.sessionId)) {
    return session.name || t("chat:chatTabName", { index: index + 1 });
  }
  return session.kind === "config" ? t("chat:configurationChatTab") : t("chat:newChatTab");
}

function QuickChatConversationTab({
  session,
  ...props
}: {
  session: QuickChatSession;
  name: string;
  isActive: boolean;
  onActivate: () => void;
  onClose: () => void;
  onRename: (name: string) => void;
  onMoveLeft?: () => void;
  onMoveRight?: () => void;
  canMoveLeft?: boolean;
  canMoveRight?: boolean;
  dragProps?: QuickChatTabDragProps;
}) {
  const isWorking = useAppStore((state) =>
    selectQuickChatSessionIsWorking(state, session.sessionId),
  );

  return (
    <QuickChatTabItem
      {...props}
      isRenameable={!isQuickChatSetupSessionId(session.sessionId)}
      isWorking={!isQuickChatSetupSessionId(session.sessionId) && isWorking}
      kind={session.kind}
      dragProps={props.dragProps}
    />
  );
}

type SortableQuickChatTabProps = {
  reference: string;
  isActive: boolean;
  children: (dragProps: QuickChatTabDragProps) => ReactNode;
};

function SortableQuickChatTab({ reference, isActive, children }: SortableQuickChatTabProps) {
  const {
    attributes,
    listeners,
    setActivatorNodeRef,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: reference });
  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.55 : undefined,
      }}
      data-testid="quick-chat-sortable-tab"
      data-tab-reference={reference}
      data-quick-chat-active={isActive ? "" : undefined}
      className={cn("shrink-0", isDragging && "z-50")}
    >
      {children({ attributes, listeners, setActivatorNodeRef })}
    </div>
  );
}

function useQuickChatTabDnd(sortableOrder: string[], onTabOrderChange?: (order: string[]) => void) {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: DRAG_ACTIVATION_DISTANCE } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: TOUCH_DRAG_DELAY_MS, tolerance: TOUCH_DRAG_TOLERANCE },
    }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const moveTab = useCallback(
    (reference: string, delta: -1 | 1) => {
      if (!onTabOrderChange) return;
      const index = sortableOrder.indexOf(reference);
      const targetIndex = index + delta;
      if (index < 0 || targetIndex < 0 || targetIndex >= sortableOrder.length) return;
      onTabOrderChange(arrayMove(sortableOrder, index, targetIndex));
    },
    [onTabOrderChange, sortableOrder],
  );
  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      if (!onTabOrderChange || !event.over || event.active.id === event.over.id) return;
      const activeIndex = sortableOrder.indexOf(String(event.active.id));
      const overIndex = sortableOrder.indexOf(String(event.over.id));
      if (activeIndex < 0 || overIndex < 0) return;
      onTabOrderChange(arrayMove(sortableOrder, activeIndex, overIndex));
    },
    [onTabOrderChange, sortableOrder],
  );

  return { sensors, moveTab, handleDragEnd };
}

type QuickChatSortableTabItemProps = {
  reference: string;
  session: QuickChatSession;
  name: string;
  isActive: boolean;
  canMoveLeft: boolean;
  canMoveRight: boolean;
  onTabChange: (sessionId: string) => void;
  onTabClose: (sessionId: string) => void;
  onRename: (sessionId: string, name: string) => void;
  moveTab: (reference: string, delta: -1 | 1) => void;
};

function QuickChatSortableTabItem({
  reference,
  session,
  name,
  isActive,
  canMoveLeft,
  canMoveRight,
  onTabChange,
  onTabClose,
  onRename,
  moveTab,
}: QuickChatSortableTabItemProps) {
  return (
    <SortableQuickChatTab reference={reference} isActive={isActive}>
      {(dragProps) => (
        <QuickChatConversationTab
          session={session}
          name={name}
          isActive={isActive}
          onActivate={() => onTabChange(session.sessionId)}
          onClose={() => onTabClose(session.sessionId)}
          onRename={(nextName) => onRename(session.sessionId, nextName)}
          onMoveLeft={() => moveTab(reference, -1)}
          onMoveRight={() => moveTab(reference, 1)}
          canMoveLeft={canMoveLeft}
          canMoveRight={canMoveRight}
          dragProps={dragProps}
        />
      )}
    </SortableQuickChatTab>
  );
}

function QuickChatNewChatButton({ onNewChat }: { onNewChat: () => void }) {
  const { t } = useTranslation();
  return (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      className="h-11 w-11 shrink-0 cursor-pointer sm:h-6 sm:w-6"
      aria-label={t("sidebar:quickChatNewAgent")}
      data-testid="quick-chat-new-agent"
      onClick={onNewChat}
    >
      <IconPlus className="h-4 w-4 sm:h-3.5 sm:w-3.5" aria-hidden />
    </Button>
  );
}

type QuickChatTabStripProps = {
  sessions: QuickChatSession[];
  sortableOrder: string[];
  sessionByReference: Map<string, QuickChatSession>;
  activeSessionId: string | null;
  onTabChange: (sessionId: string) => void;
  onTabClose: (sessionId: string) => void;
  onNewChat: () => void;
  onRename: (sessionId: string, name: string) => void;
  moveTab: (reference: string, delta: -1 | 1) => void;
  onCloseModal?: () => void;
};

function SizeButton() {
  const host = useAssistantPresentation();
  const { t } = useTranslation();
  if (!host) return null;
  const Icon = host.expanded ? IconMinimize : IconMaximize;
  const label = host.expanded ? t("today:restore") : t("today:expand");
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="size-7 shrink-0 cursor-pointer p-0 max-md:size-11 pointer-coarse:size-11"
      aria-label={label}
      title={label}
      aria-pressed={host.expanded}
      data-testid="assistant-size"
      onClick={() => host.setExpanded(!host.expanded)}
    >
      <Icon className="size-4" />
    </Button>
  );
}

function QuickChatTabStrip({
  sessions,
  sortableOrder,
  sessionByReference,
  activeSessionId,
  onTabChange,
  onTabClose,
  onNewChat,
  onRename,
  moveTab,
  onCloseModal,
}: QuickChatTabStripProps) {
  const { t } = useTranslation();
  const host = useAssistantPresentation();
  const start = useRef<{ x: number; y: number } | null>(null);
  const setupSessions = sessions.filter((session) => isQuickChatSetupSessionId(session.sessionId));
  const stripRef = useActiveQuickChatTabReveal(
    activeSessionId ? conversationTabReference(activeSessionId) : null,
  );

  return (
    <div
      className="flex min-w-0 items-center gap-1 border-b bg-muted/20 px-2 py-1 max-md:touch-pan-x"
      onTouchStart={(event) => {
        const touch = event.touches[0];
        start.current = event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
      }}
      onTouchEnd={(event) => {
        const origin = start.current;
        start.current = null;
        if (!origin || window.innerWidth >= 768 || !host || !onCloseModal) return;
        const touch = event.changedTouches[0];
        const delta = origin.y - touch.clientY;
        if (Math.abs(delta) > 50 && Math.abs(delta) > Math.abs(origin.x - touch.clientX))
          host.setExpanded(delta > 0);
      }}
    >
      <div
        ref={stripRef}
        className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto scrollbar-hide"
      >
        {sortableOrder.map((reference, index) => {
          const session = sessionByReference.get(reference);
          if (!session) return null;
          const sessionIndex = sessions.findIndex((item) => item.sessionId === session.sessionId);
          return (
            <QuickChatSortableTabItem
              key={reference}
              reference={reference}
              session={session}
              name={quickChatTabName(t, session, sessionIndex)}
              isActive={session.sessionId === activeSessionId}
              canMoveLeft={index > 0}
              canMoveRight={index < sortableOrder.length - 1}
              onTabChange={onTabChange}
              onTabClose={onTabClose}
              onRename={onRename}
              moveTab={moveTab}
            />
          );
        })}
        {setupSessions.map((session, index) => (
          <div
            key={session.sessionId || `new-${index}`}
            className="shrink-0"
            data-quick-chat-active={session.sessionId === activeSessionId ? "" : undefined}
          >
            <QuickChatConversationTab
              session={session}
              name={quickChatTabName(t, session, sessions.indexOf(session))}
              isActive={session.sessionId === activeSessionId}
              onActivate={() => onTabChange(session.sessionId)}
              onClose={() => onTabClose(session.sessionId)}
              onRename={(name) => onRename(session.sessionId, name)}
            />
          </div>
        ))}
        <QuickChatNewChatButton onNewChat={onNewChat} />
      </div>
      {onCloseModal && <SizeButton />}
      {onCloseModal && (
        <Button
          size="sm"
          variant="ghost"
          className="size-7 shrink-0 cursor-pointer p-0 max-sm:size-11 [@media(pointer:coarse)]:size-11"
          onClick={onCloseModal}
          aria-label={t("sidebar:quickChatClose")}
          data-testid="quick-chat-close"
        >
          <IconX className="h-3.5 w-3.5" />
        </Button>
      )}
    </div>
  );
}

type QuickChatTabsProps = {
  sessions: QuickChatSession[];
  activeSessionId: string | null;
  onTabChange: (sessionId: string) => void;
  onTabClose: (sessionId: string) => void;
  onNewChat: () => void;
  onRename: (sessionId: string, name: string) => void;
  onCloseModal?: () => void;
  tabOrderSyncError: string | null;
  tabOrder?: string[];
  onTabOrderChange?: (order: string[]) => void;
};

export function QuickChatTabs({
  sessions,
  activeSessionId,
  onTabChange,
  onTabClose,
  onNewChat,
  onRename,
  onCloseModal,
  tabOrderSyncError,
  tabOrder,
  onTabOrderChange,
}: QuickChatTabsProps) {
  const { t } = useTranslation();
  const fallbackOrder = useMemo(
    () =>
      sessions
        .filter((session) => !isQuickChatSetupSessionId(session.sessionId))
        .map((session) => conversationTabReference(session.sessionId)),
    [sessions],
  );
  const sortableOrder = tabOrder ?? fallbackOrder;
  const sessionByReference = useMemo(
    () =>
      new Map(
        sessions
          .filter((session) => !isQuickChatSetupSessionId(session.sessionId))
          .map((session) => [conversationTabReference(session.sessionId), session]),
      ),
    [sessions],
  );
  const { sensors, moveTab, handleDragEnd } = useQuickChatTabDnd(sortableOrder, onTabOrderChange);
  return (
    <>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={sortableOrder} strategy={horizontalListSortingStrategy}>
          <QuickChatTabStrip
            sessions={sessions}
            sortableOrder={sortableOrder}
            sessionByReference={sessionByReference}
            activeSessionId={activeSessionId}
            onTabChange={onTabChange}
            onTabClose={onTabClose}
            onNewChat={onNewChat}
            onRename={onRename}
            moveTab={moveTab}
            onCloseModal={onCloseModal}
          />
        </SortableContext>
      </DndContext>
      {tabOrderSyncError && (
        <div
          role="alert"
          className="border-b border-destructive/30 bg-destructive/5 px-3 py-1 text-xs text-destructive"
        >
          <span className="font-medium">{t("chat:quickChatTabOrderSaveFailed")}</span>{" "}
          {t("chat:quickChatTabOrderSaveFailedDescription")}
        </div>
      )}
    </>
  );
}
