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

  return (
    <div className="w-full group/expandable">
      {/* Clickable header row */}
      <div
        className={cn(
          "flex items-center gap-3 w-full rounded px-2 py-1 -mx-2 transition-colors",
          hasExpandableContent && "hover:bg-muted/50 cursor-pointer",
        )}
        onClick={handleClick}
      >
        {/* Icon with hover-to-show chevron */}
        <div className="flex-shrink-0 relative w-4 h-4">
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
              <IconChevronDown className="h-4 w-4 text-muted-foreground absolute inset-0 opacity-0 group-hover/expandable:opacity-100 transition-opacity" />
            ) : (
              <IconChevronRight className="h-4 w-4 text-muted-foreground absolute inset-0 opacity-0 group-hover/expandable:opacity-100 transition-opacity" />
            ))}
        </div>

        {/* Header content */}
        <div className="flex-1 min-w-0">{header}</div>
      </div>

      {/* Expanded content - outside clickable area */}
      {isExpanded && hasExpandableContent && children && (
        <div className="mt-2 ml-7">{children}</div>
      )}
    </div>
  );
}
