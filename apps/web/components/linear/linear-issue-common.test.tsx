import { describe, it, expect } from "vitest";
import {
  cleanLinearErrorMessage,
  isLinearAuthError,
  priorityClass,
  stateBadgeClass,
} from "./linear-issue-common";

describe("isLinearAuthError", () => {
  it("flags 401 and 403 as auth errors", () => {
    expect(isLinearAuthError("linear api: status 401: invalid api key")).toBe(true);
    expect(isLinearAuthError("linear api: status 403: forbidden")).toBe(true);
  });

  it("does not flag 400 / 404 / 500 as auth errors", () => {
    expect(isLinearAuthError("linear api: status 400: bad input")).toBe(false);
    expect(isLinearAuthError("linear api: status 404: not found")).toBe(false);
    expect(isLinearAuthError("linear api: status 500: server error")).toBe(false);
  });

  it("matches case-insensitively on the status keyword", () => {
    expect(isLinearAuthError("STATUS 401")).toBe(true);
  });
});

describe("cleanLinearErrorMessage", () => {
  it("strips URLs", () => {
    expect(cleanLinearErrorMessage("Error see https://example.com/docs/x for details")).toBe(
      "Error see for details",
    );
  });

  it("collapses runs of whitespace", () => {
    expect(cleanLinearErrorMessage("foo    bar\n\nbaz")).toBe("foo bar baz");
  });

  it("trims leading and trailing whitespace", () => {
    expect(cleanLinearErrorMessage("   hi   ")).toBe("hi");
  });
});

describe("stateBadgeClass", () => {
  it("returns the green palette for done", () => {
    expect(stateBadgeClass("done")).toContain("green");
  });

  it("returns the amber palette for indeterminate (in-progress)", () => {
    expect(stateBadgeClass("indeterminate")).toContain("amber");
  });

  it("returns the blue palette for new", () => {
    expect(stateBadgeClass("new")).toContain("blue");
  });

  it("returns an empty string for unknown / empty category", () => {
    expect(stateBadgeClass("")).toBe("");
    expect(stateBadgeClass(undefined)).toBe("");
  });
});

describe("priorityClass", () => {
  it("flags urgent, high, medium with distinct color tones", () => {
    expect(priorityClass(1)).toContain("red");
    expect(priorityClass(2)).toContain("orange");
    expect(priorityClass(3)).toContain("amber");
  });

  it("falls back to muted for low (4), none (0), and undefined", () => {
    expect(priorityClass(4)).toContain("muted");
    expect(priorityClass(0)).toContain("muted");
    expect(priorityClass(undefined)).toContain("muted");
  });
});
