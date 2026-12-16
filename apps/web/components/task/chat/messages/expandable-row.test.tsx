import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ExpandableRow } from "./expandable-row";

afterEach(() => cleanup());

// @covers AC-UI-ASSISTANT-TIMELINE-001.6
describe("ExpandableRow classic mode semantics", () => {
  it("renders a semantic button with aria-expanded when expandable and toggles on activation", () => {
    const onToggle = vi.fn();
    render(
      <ExpandableRow
        icon={<span aria-hidden="true">*</span>}
        header={<span>Read file</span>}
        hasExpandableContent
        isExpanded={false}
        onToggle={onToggle}
      >
        <div>File content</div>
      </ExpandableRow>,
    );

    const button = screen.getByRole("button", { name: "Read file" });
    expect(button.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(button);
    expect(onToggle).toHaveBeenCalledOnce();
  });

  it("renders non-interactive container when there is no expandable content", () => {
    render(
      <ExpandableRow
        icon={<span aria-hidden="true">*</span>}
        header={<span>Static status</span>}
        hasExpandableContent={false}
        isExpanded={false}
        onToggle={() => {}}
      />,
    );

    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("Static status")).toBeTruthy();
  });
});
