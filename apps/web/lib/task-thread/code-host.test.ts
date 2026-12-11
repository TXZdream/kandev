import { describe, expect, it } from "vitest";
import type { Repository } from "@/lib/types/http";
import { codeHostUnavailable } from "./code-host";

const repos = [
  { id: "gh", provider: "github" },
  { id: "local", provider: "" },
] as Repository[];

describe("codeHostUnavailable", () => {
  it("reports a GitHub task once the status check finished without a connection", () => {
    const input = { taskRepositoryIds: ["gh"], repositories: repos, statusLoaded: true };
    expect(codeHostUnavailable({ ...input, authenticated: null })).toBe(true);
    expect(codeHostUnavailable({ ...input, authenticated: false })).toBe(true);
    expect(codeHostUnavailable({ ...input, authenticated: true })).toBe(false);
    expect(codeHostUnavailable({ ...input, statusLoaded: false, authenticated: null })).toBe(false);
  });

  it("never reports a code host for local repositories", () => {
    expect(
      codeHostUnavailable({
        taskRepositoryIds: ["local"],
        repositories: repos,
        statusLoaded: true,
        authenticated: null,
      }),
    ).toBe(false);
  });
});
