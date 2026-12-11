import { useAppStore } from "@/components/state-provider";
import { useTaskRouteSessionHydrated } from "@/components/task/task-route-session-hydration";
import type { Task } from "@/lib/types/http";

/** Route tests observe the loaded task through this Task Thread stand-in. */
export function TaskThread({ task, sessionId }: { task: Task; sessionId: string | null }) {
  const readCursor = useAppStore((state) =>
    sessionId ? (state.taskSessions.items[sessionId]?.last_read_message_id ?? "") : "",
  );
  const routeReady = useTaskRouteSessionHydrated();
  return (
    <div
      data-testid="kanban-task-shell"
      data-route-task-id={task.id}
      data-route-ready={routeReady}
      data-task-id={task.id}
      data-session-id={sessionId ?? ""}
      data-read-cursor={readCursor}
    />
  );
}
