"use client";
import type { Task } from "@/components/kanban-card";

export type MoveTaskError = {
  message: string;
  taskId: string;
  sessionId: string | null;
};

export type DragAndDropOptions = {
  visibleTasks: Task[];
  onMoveError?: (error: MoveTaskError) => void;
};
