import { useEffect } from "react";

/**
 * Keeps keyboard focus in the panel: focuses its first input when it opens,
 * and again when swapping the panel's content removes the focused element and
 * drops focus to the body. Leaving the panel on purpose is respected.
 */
export function usePanelFocus(frame: HTMLElement | null) {
  useEffect(() => {
    if (!frame) return;
    const focusInside = () => {
      const target = frame.querySelector<HTMLElement>("textarea, [contenteditable='true'], input");
      (target ?? frame).focus({ preventScroll: true });
    };
    if (!frame.contains(document.activeElement)) focusInside();
    let ownsFocus = true;
    const onFocusIn = () => (ownsFocus = true);
    const onFocusOut = (event: FocusEvent) => {
      const target = event.target as Node;
      if (event.relatedTarget && frame.contains(event.relatedTarget as Node)) return;
      queueMicrotask(() => (ownsFocus = !target.isConnected));
    };
    const observer = new MutationObserver(() => {
      if (ownsFocus && document.activeElement === document.body) focusInside();
    });
    frame.addEventListener("focusin", onFocusIn);
    frame.addEventListener("focusout", onFocusOut);
    observer.observe(frame, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      frame.removeEventListener("focusin", onFocusIn);
      frame.removeEventListener("focusout", onFocusOut);
    };
  }, [frame]);
}
