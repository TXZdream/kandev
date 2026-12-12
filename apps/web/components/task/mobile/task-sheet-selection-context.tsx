import { createContext, useContext, useEffect, useState } from "react";
import {
  createTaskSheetSelectionController,
  type TaskSheetSelectionController,
} from "./session-task-switcher-sheet-selection";

const TaskSheetSelectionContext = createContext<TaskSheetSelectionController | null>(null);

export function useTaskSheetSelectionController() {
  const shared = useContext(TaskSheetSelectionContext);
  const [local] = useState(createTaskSheetSelectionController);
  useEffect(() => () => local.invalidate(), [local]);
  return shared ?? local;
}

export function useWorkbenchTaskSelection() {
  return useContext(TaskSheetSelectionContext);
}
