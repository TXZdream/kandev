import { describe, expect, it } from "vitest";
import { resolveSpaRoute } from "./spa-routes";

describe("resolveSpaRoute Today Inbox", () => {
  it("opens Today at the root and from the Home link", () => {
    expect(resolveSpaRoute("/", new URLSearchParams()).kind).toBe("todayInbox");
    expect(resolveSpaRoute("/", new URLSearchParams("home=overview&workspaceId=ws-1")).kind).toBe(
      "todayInbox",
    );
  });

  it("keeps the board at /board and for root links that select a board item", () => {
    expect(
      resolveSpaRoute("/board", new URLSearchParams("workspaceId=ws-1&workflowId=wf-1")),
    ).toEqual({ kind: "kanban", workspaceId: "ws-1", workflowId: "wf-1" });
    expect(resolveSpaRoute("/", new URLSearchParams("taskId=t-1")).kind).toBe("kanban");
  });

  it("opens the change history", () => {
    expect(resolveSpaRoute("/today/changes", new URLSearchParams()).kind).toBe("changeHistory");
  });
});
