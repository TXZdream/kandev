import { describe, expect, it } from "vitest";
import type { Message } from "@/lib/types/http";
import { outcomeFromMessages } from "./task-outcome";

const msg = (overrides: Partial<Message>) =>
  ({
    author_type: "agent",
    type: "message",
    content: "",
    created_at: "2026-12-10T10:00:00Z",
    ...overrides,
  }) as Message;

describe("outcomeFromMessages", () => {
  it("uses the first sentence of the newest agent reply without markdown", () => {
    const outcome = outcomeFromMessages([
      msg({ content: "Older reply.", created_at: "2026-12-10T09:00:00Z" }),
      msg({
        content: "## Summary\n- Added **/healthz** with a [test](http://x). Also refactored.",
        created_at: "2026-12-10T11:00:00Z",
      }),
      msg({ type: "tool_call", content: "ran tests", created_at: "2026-12-10T12:00:00Z" }),
      msg({ author_type: "user", content: "thanks", created_at: "2026-12-10T13:00:00Z" }),
    ]);
    expect(outcome).toBe("Summary Added /healthz with a test.");
  });

  it("handles CJK sentence ends and long replies", () => {
    expect(outcomeFromMessages([msg({ content: "已添加健康检查接口。测试通过。" })])).toBe(
      "已添加健康检查接口。",
    );
    const long = outcomeFromMessages([msg({ content: "a".repeat(400) })]);
    expect(long).toHaveLength(160);
    expect(long?.endsWith("…")).toBe(true);
  });

  it("returns nothing without an agent text reply", () => {
    expect(outcomeFromMessages([msg({ content: "```\ncode only\n```" })])).toBeUndefined();
    expect(outcomeFromMessages([])).toBeUndefined();
  });
});
