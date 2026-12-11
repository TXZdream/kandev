import { describe, expect, it } from "vitest";
import type { AppState } from "@/lib/state/app-state-types";
import { boardWorkflowForStep } from "./board-workflow";

const step = (id: string, position: number) => ({ id, title: id, color: "", position });

function state(partial: {
  kanban?: Partial<AppState["kanban"]>;
  snapshots?: AppState["kanbanMulti"]["snapshots"];
}) {
  return {
    kanban: { workflowId: null, steps: [], ...partial.kanban },
    kanbanMulti: { snapshots: partial.snapshots ?? {} },
    workflows: { items: [{ id: "wf-1", name: "Delivery" }] },
  } as unknown as Pick<AppState, "kanban" | "kanbanMulti" | "workflows">;
}

describe("boardWorkflowForStep", () => {
  it("returns the single-workflow board's stages in position order", () => {
    const result = boardWorkflowForStep(
      state({ kanban: { workflowId: "wf-1", steps: [step("b", 1), step("a", 0)] } }),
      "b",
    );
    expect(result?.workflowId).toBe("wf-1");
    expect(result?.name).toBe("Delivery");
    expect(result?.steps.map((item) => item.id)).toEqual(["a", "b"]);
  });

  it("finds the workflow of a multi-workflow column, or nothing", () => {
    const snapshots = {
      "wf-2": { workflowId: "wf-2", workflowName: "Support", steps: [step("s", 0)], tasks: [] },
    } as unknown as AppState["kanbanMulti"]["snapshots"];
    expect(boardWorkflowForStep(state({ snapshots }), "s")?.name).toBe("Support");
    expect(boardWorkflowForStep(state({ snapshots }), "missing")).toBeNull();
  });
});
