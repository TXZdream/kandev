import { useCallback } from "react";
import { openExternalLink } from "@/lib/desktop/external-links";

/** Returns a stable callback that opens terminal links outside Kandev. */
export function useTerminalLinkHandler(): (event: MouseEvent, uri: string) => void {
  return useCallback((_event: MouseEvent, uri: string) => {
    void openExternalLink(uri).catch(() => undefined);
  }, []);
}
