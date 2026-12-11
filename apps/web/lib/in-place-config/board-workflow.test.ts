import { describe, expect, it } from "vitest";
import type { AppState } from "@/lib/state/app-state-types";
import { boardWorkflowIdForStep } from "./board-workflow";

const step = (id: string) => ({ id, title: id, color: "", position: 0 });

function state(partial: {
  kanban?: Partial<AppState["kanban"]>;
  snapshots?: AppState["kanbanMulti"]["snapshots"];
}) {
  return {
    kanban: { workflowId: null, steps: [], ...partial.kanban },
    kanbanMulti: { snapshots: partial.snapshots ?? {} },
  } as unknown as Pick<AppState, "kanban" | "kanbanMulti">;
}

describe("boardWorkflowIdForStep", () => {
  it("resolves a column of the single-workflow board", () => {
    const board = state({ kanban: { workflowId: "wf-1", steps: [step("a")] } });
    expect(boardWorkflowIdForStep(board, "a")).toBe("wf-1");
  });

  it("resolves a column of a multi-workflow board, or nothing", () => {
    const snapshots = {
      "wf-2": { workflowId: "wf-2", workflowName: "Support", steps: [step("s")], tasks: [] },
    } as unknown as AppState["kanbanMulti"]["snapshots"];
    expect(boardWorkflowIdForStep(state({ snapshots }), "s")).toBe("wf-2");
    expect(boardWorkflowIdForStep(state({ snapshots }), "missing")).toBeNull();
  });
});
