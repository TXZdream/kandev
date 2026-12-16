"use client";

import { Timeline, StepTime } from "../assistant-timeline";
import type { Message } from "@/lib/types/http";
import { useId, useContext, ReactNode, memo, useCallback } from "react";
import { IconChevronDown, IconChevronRight } from "@tabler/icons-react";
import { cn } from "@/lib/utils";

type ExpandableRowProps = {
  /** The icon to display (will transition to chevron on hover when expandable) */
  icon: ReactNode;
  message?: Message;
  pinned?: boolean;
  /** Header content displayed next to the icon */
  header: ReactNode;
  /** Whether there is expandable content */
  hasExpandableContent: boolean;
  /** Current expanded state */
  isExpanded: boolean;
  /** Callback when toggled */
  onToggle: () => void;
  /** Expanded content (rendered outside clickable area) */
  children?: ReactNode;
};

export const ExpandableRow = memo(function ExpandableRow(props: ExpandableRowProps) {
  const timeline = useContext(Timeline);
  return timeline ? <TimelineRow {...props} /> : <ClassicRow {...props} />;
});

function TimelineRow({
  icon,
  message,
  pinned,
  header,
  hasExpandableContent,
  isExpanded,
  onToggle,
  children,
}: ExpandableRowProps) {
  const labelId = useId();
  const Chevron = isExpanded ? IconChevronDown : IconChevronRight;
  return (
    <div className="timeline-step group/expandable">
      <div
        className="step-line"
        onClick={(event) => {
          if (
            hasExpandableContent &&
            !pinned &&
            !(event.target as Element).closest("button, a, [role='button']")
          )
            onToggle();
        }}
      >
        <span aria-hidden="true">{icon}</span>
        <div id={labelId} className="step-label">
          {header}
        </div>
        {message && <StepTime message={message} />}
        {hasExpandableContent && !pinned && (
          <button
            type="button"
            aria-expanded={isExpanded}
            aria-labelledby={labelId}
            onClick={(event) => {
              event.stopPropagation();
              onToggle();
            }}
          >
            <Chevron size={16} aria-hidden="true" />
          </button>
        )}
      </div>
      {(pinned || isExpanded) && hasExpandableContent && (
        <div className="step-detail">{children}</div>
      )}
    </div>
  );
}

function ClassicRow({
  icon,
  header,
  hasExpandableContent,
  isExpanded,
  onToggle,
  children,
}: ExpandableRowProps) {
  const handleClick = useCallback(() => {
    if (hasExpandableContent) onToggle();
  }, [hasExpandableContent, onToggle]);

  const rowContent = (
    <>
      <div className="relative h-4 w-4 flex-shrink-0">
        <div
          className={cn(
            "absolute inset-0 transition-opacity",
            hasExpandableContent && "group-hover/expandable:opacity-0",
          )}
        >
          {icon}
        </div>
        {hasExpandableContent &&
          (isExpanded ? (
            <IconChevronDown className="absolute inset-0 h-4 w-4 text-muted-foreground opacity-0 transition-opacity group-hover/expandable:opacity-100" />
          ) : (
            <IconChevronRight className="absolute inset-0 h-4 w-4 text-muted-foreground opacity-0 transition-opacity group-hover/expandable:opacity-100" />
          ))}
      </div>
      <div className="min-w-0 flex-1 text-left">{header}</div>
    </>
  );

  return (
    <div className="group/expandable w-full">
      {hasExpandableContent ? (
        <button
          type="button"
          aria-expanded={isExpanded}
          onClick={handleClick}
          className="-mx-2 flex w-[calc(100%+1rem)] cursor-pointer items-center gap-3 rounded px-2 py-1 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11 pointer-coarse:min-h-11"
        >
          {rowContent}
        </button>
      ) : (
        <div className="-mx-2 flex w-full items-center gap-3 rounded px-2 py-1">{rowContent}</div>
      )}

      {isExpanded && hasExpandableContent && children && (
        <div className="ml-7 mt-2">{children}</div>
      )}
    </div>
  );
}
