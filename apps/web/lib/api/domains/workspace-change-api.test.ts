import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { undoWorkspaceChange } from "./workspace-change-api";

const fetchSpy = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchSpy.mockReset();
  vi.stubGlobal("fetch", fetchSpy);
});

afterEach(() => vi.unstubAllGlobals());

function respond(status: number, body: unknown) {
  fetchSpy.mockResolvedValueOnce(
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }),
  );
}

describe("undoWorkspaceChange", () => {
  it("returns the undone change", async () => {
    respond(200, { change: { id: "c1", status: "undone" } });
    const result = await undoWorkspaceChange("ws 1", "c1");
    expect(result).toEqual({ status: "undone", change: { id: "c1", status: "undone" } });
    expect(String(fetchSpy.mock.calls[0][0])).toContain(
      "/api/v1/workspaces/ws%201/changes/c1/undo",
    );
  });

  it("names the change that blocks the undo", async () => {
    respond(409, {
      error: "changed",
      error_code: "change_conflict",
      blocking_change: { id: "c2" },
    });
    await expect(undoWorkspaceChange("ws", "c1")).resolves.toEqual({
      status: "conflict",
      blocking: { id: "c2" },
    });
  });

  it("reports an already undone change", async () => {
    respond(409, { error: "done", error_code: "change_already_undone" });
    await expect(undoWorkspaceChange("ws", "c1")).resolves.toEqual({ status: "already-undone" });
  });
});
