import { describe, expect, it } from "vitest";
import type { Repository } from "@/lib/types/http";
import { codeHostUnavailable, taskCodeHosts } from "./code-host";

const repos = [
  { id: "gh", provider: "github" },
  { id: "gl", provider: "gitlab" },
  { id: "local", provider: "" },
] as Repository[];

describe("taskCodeHosts", () => {
  it("lists only the code hosts behind the task repositories", () => {
    expect(taskCodeHosts(["gl"], repos)).toEqual(["gitlab"]);
    expect(taskCodeHosts(["gh", "gl"], repos)).toEqual(["github", "gitlab"]);
    expect(taskCodeHosts(["local"], repos)).toEqual([]);
  });
});

describe("codeHostUnavailable", () => {
  it("reports a host once its status check finished without a connection", () => {
    expect(codeHostUnavailable(["github"], { github: false, gitlab: true })).toBe(true);
    expect(codeHostUnavailable(["gitlab"], { github: true, gitlab: false })).toBe(true);
    expect(codeHostUnavailable(["github", "gitlab"], { github: true, gitlab: false })).toBe(true);
    expect(codeHostUnavailable(["gitlab"], { github: true, gitlab: true })).toBe(false);
  });

  it("waits for the status check and ignores hosts the task does not use", () => {
    expect(codeHostUnavailable(["gitlab"], { github: false, gitlab: null })).toBe(false);
    expect(codeHostUnavailable([], { github: false, gitlab: false })).toBe(false);
  });
});
