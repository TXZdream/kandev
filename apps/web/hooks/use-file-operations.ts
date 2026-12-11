import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { getWebSocketClient } from "@/lib/ws/connection";
import type { WebSocketClient } from "@/lib/ws/client";
import { requestFileContent } from "@/lib/ws/workspace-files";
import { triggerFileDownload } from "@/lib/utils/file-download";
import { useToast } from "@/components/toast-provider";

type DownloadResult = { ok: true } | { ok: false; error?: string };

/**
 * Fetch a file from the workspace and trigger a browser download.
 * Extracted from the hook so it can be unit-tested without React.
 */
export async function downloadFileContent(
  client: WebSocketClient,
  sessionId: string,
  path: string,
  unknownError: string,
  repo?: string,
): Promise<DownloadResult> {
  try {
    const response = repo
      ? await requestFileContent(client, sessionId, path, repo)
      : await requestFileContent(client, sessionId, path);
    if (response.error) return { ok: false, error: response.error };
    triggerFileDownload({
      fileName: path,
      content: response.content,
      isBinary: !!response.is_binary,
    });
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : unknownError };
  }
}

export function useFileOperations(sessionId: string | null) {
  const { toast } = useToast();
  const { t } = useTranslation("task");
  const unknownError = t("common:anUnknownErrorOccurred");

  const handleDownloadFile = useCallback(
    async (path: string, repo?: string): Promise<boolean> => {
      const client = getWebSocketClient();
      if (!client || !sessionId) return false;
      const result = await downloadFileContent(client, sessionId, path, unknownError, repo);
      if (!result.ok) {
        toast({
          title: t("task:failedToDownloadFile"),
          description: result.error || unknownError,
          variant: "error",
        });
        return false;
      }
      return true;
    },
    [sessionId, t, toast, unknownError],
  );

  return { downloadFile: handleDownloadFile };
}
