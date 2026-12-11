import { describe, expect, it } from "vitest";
import { resolveSpaRoute } from "./spa-routes";

const enabled = { todayInboxEnabled: true };

describe("resolveSpaRoute Today Inbox", () => {
  it("opens Today at the root and from the Home link", () => {
    expect(resolveSpaRoute("/", new URLSearchParams(), enabled).kind).toBe("todayInbox");
    expect(
      resolveSpaRoute("/", new URLSearchParams("home=overview&workspaceId=ws-1"), enabled).kind,
    ).toBe("todayInbox");
  });

  it("keeps the board at /board and for root links that select a board item", () => {
    expect(
      resolveSpaRoute("/board", new URLSearchParams("workspaceId=ws-1&workflowId=wf-1"), enabled),
    ).toEqual({ kind: "kanban", workspaceId: "ws-1", workflowId: "wf-1" });
    expect(resolveSpaRoute("/", new URLSearchParams("taskId=t-1"), enabled).kind).toBe("kanban");
  });

  it("leaves the root on the board while the flag is off", () => {
    expect(resolveSpaRoute("/", new URLSearchParams()).kind).toBe("kanban");
  });

  it("opens the change history only while the flag is on", () => {
    expect(resolveSpaRoute("/today/changes", new URLSearchParams(), enabled).kind).toBe(
      "changeHistory",
    );
    expect(resolveSpaRoute("/today/changes", new URLSearchParams()).kind).toBe("kanban");
  });
});
