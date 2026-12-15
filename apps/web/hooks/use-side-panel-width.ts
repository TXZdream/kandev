import { useCallback, useEffect, useState } from "react";
import { getLocalStorage, setLocalStorage } from "@/lib/local-storage";

// Leave room for the page beside an expanded sidebar at 1280px.
const DEFAULT_WIDTH_PX = 440;

function readStoredWidth(storageKey: string): number {
  const stored = getLocalStorage<number>(storageKey, DEFAULT_WIDTH_PX);
  return Number.isFinite(stored) && stored > 0 ? stored : DEFAULT_WIDTH_PX;
}

/**
 * A side panel's chosen width, persisted under its own key so resizing one
 * panel never moves another. The value is floored to the panel's minimum at
 * render time, never here.
 */
export function useSidePanelWidth(storageKey: string) {
  const [widthPx, setWidthPx] = useState(DEFAULT_WIDTH_PX);

  useEffect(() => {
    setWidthPx(readStoredWidth(storageKey));
  }, [storageKey]);

  const updateWidth = useCallback(
    (next: number) => {
      setWidthPx(next);
      setLocalStorage(storageKey, next);
    },
    [storageKey],
  );

  return { widthPx, updateWidth };
}
