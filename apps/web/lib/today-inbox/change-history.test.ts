import { afterEach, expect, it, vi } from "vitest";
import { listChangeHistory } from "@/lib/api/domains/workspace-change-api";

afterEach(() => vi.unstubAllGlobals());

it("keeps the server's order for changes and confirmations within one millisecond", async () => {
  const page = {
    entries: [
      { key: "change:c", at: "2026-12-10T10:00:00.000300Z", change: { id: "c" } },
      { key: "hold:h", at: "2026-12-10T10:00:00.000200Z", hold: { id: "h" } },
    ],
    next: "hold:h",
  };
  const fetchSpy = vi
    .fn()
    .mockResolvedValueOnce(Response.json(page))
    .mockResolvedValueOnce(Response.json({ entries: [] }));
  vi.stubGlobal("fetch", fetchSpy);
  const first = await listChangeHistory("ws 1");
  expect(first.entries.map((entry) => entry.key)).toEqual(["change:c", "hold:h"]);
  await listChangeHistory("ws 1", first.next);
  expect(String(fetchSpy.mock.calls[1][0])).toContain(
    "/workspaces/ws%201/change-history?before=hold%3Ah",
  );
});
