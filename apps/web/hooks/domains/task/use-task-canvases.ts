"use client";

import { useEffect, useState } from "react";
import { useAppStore } from "@/components/state-provider";
import { useFeature } from "@/hooks/domains/features/use-feature";
import { listTaskCanvases, type Canvas } from "@/lib/api/domains/canvas-api";
import { useCanvasLifecycleRevision } from "@/lib/canvas-lifecycle";

const EMPTY_CANVASES: Canvas[] = [];
const OPENABLE_STATUSES = new Set(["active", "pending", "error"]);

/** The canvases a task's agent published, kept current by canvas events and reconnects. */
export function useTaskCanvases(taskId: string, workspaceId: string): Canvas[] {
  const enabled = useFeature("canvases");
  const connected = useAppStore((state) => state.connection.status === "connected");
  const revision = useCanvasLifecycleRevision();
  const [loaded, setLoaded] = useState({ taskId, canvases: EMPTY_CANVASES });

  useEffect(() => {
    if (!enabled) return;
    let current = true;
    listTaskCanvases(taskId, { workspaceId, cache: "no-store" })
      .then((response) => {
        if (!current) return;
        const canvases = response.canvases.filter((canvas) => OPENABLE_STATUSES.has(canvas.status));
        setLoaded({ taskId, canvases });
      })
      // Keep the last list; the next canvas event or reconnect reads it again.
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [connected, enabled, revision, taskId, workspaceId]);

  return enabled && loaded.taskId === taskId ? loaded.canvases : EMPTY_CANVASES;
}
