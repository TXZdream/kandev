import { describe, expect, it } from "vitest";
import { changedStageFields } from "./stage-fields";

describe("changedStageFields", () => {
  const stored = { name: "Review", prompt: "Check the tests." };

  it("sends a rename without touching the instructions", () => {
    expect(changedStageFields(stored, { ...stored, name: "QA review" })).toEqual({
      name: "QA review",
    });
  });

  it("sends cleared instructions only when the user cleared them", () => {
    expect(changedStageFields(stored, { ...stored, prompt: "" })).toEqual({ prompt: "" });
    expect(changedStageFields(stored, stored)).toEqual({});
  });
});
