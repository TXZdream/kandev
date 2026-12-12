import { describe, expect, it } from "vitest";
import { isMRDraft } from "./gitlab-merge-state";

describe("isMRDraft", () => {
  it.each([
    [{ draft: true }, true],
    [{ detailed_merge_status: "draft_status" }, true],
    [{ draft: true, detailed_merge_status: "mergeable" }, true],
    [{ draft: false, detailed_merge_status: "mergeable" }, false],
    [{}, false],
  ])("%j -> %s", (mr, want) => {
    expect(isMRDraft(mr)).toBe(want);
  });
});
