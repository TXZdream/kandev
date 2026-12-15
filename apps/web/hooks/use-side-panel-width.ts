import { useCallback, useEffect, useState } from "react";
import { getLocalStorage, setLocalStorage } from "@/lib/local-storage";
import { PREVIEW_PANEL } from "@/lib/settings/constants";

function readStoredWidth(storageKey: string, defaultWidthPx: number): number {
  const stored = getLocalStorage<number>(storageKey, defaultWidthPx);
  return Number.isFinite(stored) && stored > 0 ? stored : defaultWidthPx;
}

/**
 * A side panel's chosen width, persisted under its own key so resizing one
 * panel never moves another. The value is floored to the panel's minimum at
 * render time, never here.
 */
export function useSidePanelWidth(
  storageKey: string,
  defaultWidthPx: number = PREVIEW_PANEL.DEFAULT_WIDTH_PX,
) {
  const [widthPx, setWidthPx] = useState(defaultWidthPx);

  useEffect(() => {
    setWidthPx(readStoredWidth(storageKey, defaultWidthPx));
  }, [storageKey, defaultWidthPx]);

  const updateWidth = useCallback(
    (next: number) => {
      setWidthPx(next);
      setLocalStorage(storageKey, next);
    },
    [storageKey],
  );

  return { widthPx, updateWidth };
}
