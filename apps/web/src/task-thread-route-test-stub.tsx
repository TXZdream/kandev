import { KanbanTaskShell } from "@/app/tasks/[id]/kanban-task-shell";
import type { Task } from "@/lib/types/http";

/** Route tests render the loaded task through their KanbanTaskShell stub. */
export function TaskThread({ task, sessionId }: { task: Task; sessionId: string | null }) {
  return (
    <KanbanTaskShell
      task={task}
      taskId={task.id}
      sessionId={sessionId}
      initialRepositories={[]}
      initialScripts={[]}
      defaultLayouts={{}}
    />
  );
}
