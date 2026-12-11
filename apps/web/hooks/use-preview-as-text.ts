import { useCallback, useEffect, useRef, useState } from "react";
import { getWebSocketClient } from "@/lib/ws/connection";
import { requestFileContent } from "@/lib/ws/workspace-files";

/** Loads a file's text on demand when a plugin preview falls back to plain text. */
export function usePreviewAsText(path: string, repo: string | undefined, sessionId: string) {
  const [file, setFile] = useState<{ content: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const generation = useRef<symbol>(Symbol());
  const clear = useCallback(() => {
    generation.current = Symbol();
    setFile(null);
    setFailed(false);
    setLoading(false);
  }, []);
  useEffect(() => {
    clear();
    return () => {
      generation.current = Symbol();
    };
  }, [path, repo, sessionId, clear]);
  const load = useCallback(async () => {
    const client = getWebSocketClient();
    if (!client) return;
    const request = generation.current;
    setLoading(true);
    setFailed(false);
    try {
      const response = await requestFileContent(client, sessionId, path, repo);
      if (response.is_binary) throw new Error();
      if (generation.current === request) setFile({ content: response.content });
    } catch {
      if (generation.current === request) setFailed(true);
    } finally {
      if (generation.current === request) setLoading(false);
    }
  }, [path, repo, sessionId]);
  return { file, failed, loading, load, clear };
}
