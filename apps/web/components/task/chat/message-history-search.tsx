"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { searchHistory, type MessageHistoryEntry, type SearchHit } from "./message-history";
import { HitRow } from "./message-history-search-row";
import { useTranslation } from "react-i18next";

type MessageHistorySearchProps = {
  /** Newest-first list of the user's previous messages for this session. */
  history: readonly MessageHistoryEntry[];
  /** True while older messages are still being paginated in from the backend
   *  (overlay-driven drain). The list updates live as more arrive. */
  isLoadingOlder?: boolean;
  /** Bottom-anchor rect (typically the chat input's bounding rect). The
   *  overlay positions itself directly above this rect. */
  anchorRect: DOMRect | null;
  /** DOM node to portal the overlay into. On the main task chat panel this is
   *  `document.body`; inside a dialog or the assistant panel it is that
   *  positioned element, so focus and Escape there belong to this overlay. */
  container: Element;
  onClose: () => void;
  onEscapeDismiss: () => void;
  /** Invoked when the user picks a result. `index` is the position in
   *  `history` so the editor's history navigation can resume from there. */
  onSelect: (index: number) => void;
};

const OVERLAY_HEIGHT = 280;
const OVERLAY_MAX_WIDTH = 700;

function clampSelectedIndex(prev: number, hitCount: number): number {
  if (hitCount === 0) return 0;
  if (prev >= hitCount) return hitCount - 1;
  if (prev < 0) return 0;
  return prev;
}

function useHits(history: readonly MessageHistoryEntry[], query: string): SearchHit[] {
  return useMemo(() => searchHistory(history, query), [history, query]);
}

/** Track the selected index without an effect: reset to 0 when the query
 *  changes (state-during-render pattern), then clamp against the live hit
 *  count when reading. The setter remains stable so handlers can move it. */
function useSelectedIndex(hitCount: number, query: string) {
  const [rawSelectedIndex, setSelectedIndex] = useState(0);
  const [trackedQuery, setTrackedQuery] = useState(query);
  if (trackedQuery !== query) {
    setTrackedQuery(query);
    setSelectedIndex(0);
  }
  const selectedIndex = clampSelectedIndex(rawSelectedIndex, hitCount);
  return [selectedIndex, setSelectedIndex] as const;
}

type OverlayKeyArgs = {
  hits: SearchHit[];
  selectedIndex: number;
  setSelectedIndex: React.Dispatch<React.SetStateAction<number>>;
  onSelect: (index: number) => void;
  onEscapeDismiss: () => void;
};

function handleOverlayKeyDown(event: React.KeyboardEvent, args: OverlayKeyArgs) {
  const { hits, selectedIndex, setSelectedIndex, onSelect, onEscapeDismiss } = args;
  if (event.key === "ArrowDown") {
    event.preventDefault();
    setSelectedIndex((i) => Math.min(i + 1, hits.length - 1));
    return;
  }
  if (event.key === "ArrowUp") {
    event.preventDefault();
    setSelectedIndex((i) => Math.max(i - 1, 0));
    return;
  }
  if (event.key === "Enter") {
    event.preventDefault();
    const hit = hits[selectedIndex];
    if (hit) onSelect(hit.index);
    return;
  }
  if (event.key === "Escape") {
    event.preventDefault();
    // Claim the key here: once the reverse-search overlay is closed, nothing
    // further up the tree (e.g. a clarification panel's own
    // Escape-collapses handler) should also react to the same keypress.
    event.stopPropagation();
    onEscapeDismiss();
  }
}

function useScrollSelectedIntoView(
  selectedIndex: number,
  listRef: React.RefObject<HTMLDivElement | null>,
) {
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const item = list.querySelector<HTMLElement>(`[data-hit-index="${selectedIndex}"]`);
    if (item) item.scrollIntoView({ block: "nearest" });
  }, [selectedIndex, listRef]);
}

export type ContainerPaddingBox = {
  /** Padding-box left edge, in viewport coordinates. */
  left: number;
  /** Padding-box width (border-box width minus both border widths). */
  width: number;
  /** Padding-box bottom edge, in viewport coordinates. */
  bottom: number;
};

type PaddingBoxSource = {
  getBoundingClientRect: () => DOMRect;
  clientLeft: number;
  clientTop: number;
  clientWidth: number;
  clientHeight: number;
};

/**
 * The padding box of a positioned container, which is the containing block of
 * an absolutely positioned descendant. `getBoundingClientRect()` returns the
 * border box, so the border widths are taken off.
 */
export function containerPaddingBox(container: PaddingBoxSource): ContainerPaddingBox {
  const rect = container.getBoundingClientRect();
  return {
    left: rect.left + container.clientLeft,
    width: container.clientWidth,
    bottom: rect.top + container.clientTop + container.clientHeight,
  };
}

/**
 * Places the overlay above the anchor. Without a container box the overlay is
 * fixed to the viewport; with one it is absolute inside that positioned box.
 */
export function computeStyle(
  anchorRect: DOMRect | null,
  containerBox: ContainerPaddingBox | null,
): React.CSSProperties | null {
  if (!anchorRect) return null;
  const originLeft = containerBox?.left ?? 0;
  const originWidth = containerBox?.width ?? window.innerWidth;
  const originBottom = containerBox?.bottom ?? window.innerHeight;
  const left = Math.max(8, anchorRect.left - originLeft);
  const maxWidth = Math.min(OVERLAY_MAX_WIDTH, Math.max(200, originWidth - left - 8));
  return {
    position: containerBox ? "absolute" : "fixed",
    left,
    width: Math.min(maxWidth, anchorRect.width || maxWidth),
    bottom: originBottom - anchorRect.top + 8,
    maxHeight: OVERLAY_HEIGHT,
    zIndex: 60,
    pointerEvents: "auto",
  };
}

// Closes the overlay when focus has left its input. Focus elsewhere in a
// hosting dialog or panel still counts as owned, because that container holds
// only this composer. `document.body` never counts: it would claim Escape from
// every other composer on the page. The `document` listener runs before the
// clarification carousel's `window` listener.
function useReverseSearchEscapeFallback(
  containerRef: React.RefObject<HTMLDivElement | null>,
  container: Element,
  onEscapeDismiss: () => void,
) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const el = containerRef.current;
      if (!el) return;
      const target = event.target as Node | null;
      const active = document.activeElement;
      const ownedByPopup = (target && el.contains(target)) || (active && el.contains(active));
      const ownedByDialog =
        container !== document.body &&
        ((target && container.contains(target)) || (active && container.contains(active)));
      if (!ownedByPopup && !ownedByDialog) return;
      event.preventDefault();
      event.stopPropagation();
      onEscapeDismiss();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onEscapeDismiss, container, containerRef]);
}

export function MessageHistorySearch({
  history,
  isLoadingOlder = false,
  anchorRect,
  container,
  onClose,
  onEscapeDismiss,
  onSelect,
}: MessageHistorySearchProps) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const hits = useHits(history, query);
  const [selectedIndex, setSelectedIndex] = useSelectedIndex(hits.length, query);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    requestAnimationFrame(() => inputRef.current?.focus());
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        onClose();
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [onClose]);

  useReverseSearchEscapeFallback(containerRef, container, onEscapeDismiss);
  useScrollSelectedIntoView(selectedIndex, listRef);

  if (typeof document === "undefined") return null;
  const containerBox = container === document.body ? null : containerPaddingBox(container);
  const style = computeStyle(anchorRect, containerBox);
  if (!style) return null;

  const overlay = (
    <div
      ref={containerRef}
      style={style}
      className="overflow-hidden rounded-lg bg-popover text-popover-foreground shadow-md ring-1 ring-foreground/10"
      data-testid="history-search-overlay"
    >
      <div className="flex items-center gap-2 px-2 py-1.5 border-b border-border/50">
        <span className="text-xs font-medium text-muted-foreground shrink-0">
          {t("task:reverseISearch")}
        </span>
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) =>
            handleOverlayKeyDown(e, {
              hits,
              selectedIndex,
              setSelectedIndex,
              onSelect,
              onEscapeDismiss,
            })
          }
          placeholder={t("task:typeToSearchPreviousMessages")}
          className="flex-1 bg-transparent text-xs outline-none placeholder:text-muted-foreground"
          data-testid="history-search-input"
        />
        {isLoadingOlder && (
          <span
            className="text-[10px] text-muted-foreground shrink-0"
            data-testid="history-search-loading-older"
          >
            {t("task:loadingOlder")}
          </span>
        )}
      </div>
      <div
        ref={listRef}
        className="overflow-y-auto py-1 scrollbar-thin"
        style={{ maxHeight: OVERLAY_HEIGHT - 36 }}
      >
        {hits.length === 0 ? (
          <div className="px-3 py-2 text-xs text-muted-foreground">{t("task:noMatches")}</div>
        ) : (
          hits.map((hit, rowIndex) => (
            <HitRow
              key={hit.index}
              hit={hit}
              isSelected={rowIndex === selectedIndex}
              rowIndex={rowIndex}
              onMouseEnter={setSelectedIndex}
              onClick={onSelect}
            />
          ))
        )}
      </div>
    </div>
  );

  return createPortal(overlay, container);
}
