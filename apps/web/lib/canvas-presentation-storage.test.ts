import { beforeEach, describe, expect, it } from "vitest";
import {
  canvasPresentationKey,
  type CanvasPresentationIdentity,
} from "./canvas-presentation-storage";

const identity: CanvasPresentationIdentity = {
  userId: "user-1",
  workspaceId: "workspace-1",
  taskId: "task-1",
  canvasId: "canvas-1",
};

beforeEach(() => {
  window.sessionStorage.clear();
});

describe("canvas presentation receipts", () => {
  it("keys receipts by the complete user, workspace, task, and canvas identity", () => {
    expect(canvasPresentationKey(identity)).not.toBe(
      canvasPresentationKey({ ...identity, userId: "user-2" }),
    );
    expect(canvasPresentationKey(identity)).not.toBe(
      canvasPresentationKey({ ...identity, workspaceId: "workspace-2" }),
    );
    expect(canvasPresentationKey(identity)).not.toBe(
      canvasPresentationKey({ ...identity, taskId: "task-2" }),
    );
    expect(canvasPresentationKey(identity)).not.toBe(
      canvasPresentationKey({ ...identity, canvasId: "canvas-2" }),
    );
  });
});
