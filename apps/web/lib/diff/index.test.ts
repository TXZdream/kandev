import { describe, expect, it } from "vitest";
import { formatLineRange } from "./index";

describe("formatLineRange", () => {
  it("renders a single-line range as Lx", () => {
    expect(formatLineRange(10, 10)).toBe("L10");
  });

  it("renders a multi-line range as Lx-y", () => {
    expect(formatLineRange(10, 15)).toBe("L10-15");
  });
});
