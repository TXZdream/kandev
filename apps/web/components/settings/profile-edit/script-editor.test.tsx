import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ScriptEditor } from "./script-editor";

afterEach(cleanup);

describe("ScriptEditor", () => {
  it("exposes the accessible name and read-only state on the editable content", async () => {
    const { container } = render(
      <ScriptEditor value="echo hi" onChange={() => {}} ariaLabel="Setup script" readOnly />,
    );
    await waitFor(() =>
      expect(container.querySelector(".cm-content")?.getAttribute("aria-label")).toBe(
        "Setup script",
      ),
    );
    const content = container.querySelector(".cm-content");
    expect(content?.getAttribute("contenteditable")).toBe("false");
    expect(content?.textContent).toContain("echo hi");
  });
});
