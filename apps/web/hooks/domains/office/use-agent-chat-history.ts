import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api/client";
import { readAgentChat, type ChatHistory } from "@/lib/api/domains/office-agent-chat";

function isActive(state?: string) {
  return state === "queued" || state === "claimed" || state === "running";
}

// Pages arrive newest first. The newest occurrence owns both content and delivery.
function combine(pages: ChatHistory[]): ChatHistory {
  if (pages.length === 1) return pages[0];
  const seen = new Set<string>();
  const messages: ChatHistory["messages"] = [];
  const delivery: ChatHistory["delivery"] = {};
  for (const page of pages) {
    for (let i = page.messages.length - 1; i >= 0; i--) {
      const message = page.messages[i];
      const id = message.id;
      if (seen.has(id)) continue;
      seen.add(id);
      messages.push(message);
      if (Object.hasOwn(page.delivery, id)) delivery[id] = page.delivery[id];
    }
  }
  return { messages: messages.reverse(), delivery, before: pages[pages.length - 1].before };
}

async function readLatest(path: string, previous: ChatHistory | null, signal: AbortSignal) {
  let page = await readAgentChat(path, undefined, signal);
  const pages = [page];
  const target =
    previous?.messages.find((m) => isActive(previous.delivery[m.id]?.status)) ??
    previous?.messages.at(-1);
  // Refresh through the oldest outstanding message, even if newer messages pushed it off page one.
  while (page.before && target && !page.messages.some((m) => m.id === target.id)) {
    page = await readAgentChat(path, page.before, signal);
    pages.push(page);
  }
  return combine(pages);
}

export function useAgentChatHistory(path: string) {
  const [history, setHistory] = useState<ChatHistory | null>(null);
  const [readError, setReadError] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const latest = useRef<ChatHistory | null>(null);
  const latestRequest = useRef<AbortController | null>(null);
  const olderRequest = useRef<AbortController | null>(null);
  const commit = useCallback((data: ChatHistory | null) => {
    latest.current = data;
    setHistory(data);
  }, []);

  const onError = useCallback(
    (e: unknown) => {
      if (e instanceof ApiError && [401, 403, 404].includes(e.status)) {
        latestRequest.current?.abort();
        olderRequest.current?.abort();
        commit(null);
      }
      setReadError(true);
    },
    [commit],
  );

  const refresh = useCallback(async () => {
    latestRequest.current?.abort();
    const controller = new AbortController();
    latestRequest.current = controller;
    try {
      const page = await readLatest(path, latest.current, controller.signal);
      if (controller.signal.aborted) return;
      const current = latest.current;
      commit(
        current && page.before && !page.messages.some((m) => m.id === current.messages[0]?.id)
          ? combine([page, current])
          : page,
      );
      setReadError(false);
    } catch (e) {
      if (!controller.signal.aborted) onError(e);
    }
  }, [path, commit, onError]);

  async function older() {
    const before = latest.current?.before;
    if (!before || olderRequest.current) return;
    const controller = new AbortController();
    olderRequest.current = controller;
    setLoadingOlder(true);
    try {
      const page = await readAgentChat(path, before, controller.signal);
      if (controller.signal.aborted || latest.current?.before !== before) return;
      commit(combine([latest.current, page]));
      setReadError(false);
    } catch (e) {
      if (!controller.signal.aborted) onError(e);
    } finally {
      olderRequest.current = null;
      setLoadingOlder(false);
    }
  }
  const active = history?.messages.some((m) => isActive(history.delivery[m.id]?.status));
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      if (!document.hidden) await refresh();
      if (!stopped) timer = setTimeout(poll, active ? 2500 : 30000);
    }
    function onVisible() {
      if (!document.hidden) void refresh();
    }
    void poll();
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearTimeout(timer);
      latestRequest.current?.abort();
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh, active]);
  useEffect(() => () => olderRequest.current?.abort(), []);
  return { history, readError, loadingOlder, refresh, older };
}
