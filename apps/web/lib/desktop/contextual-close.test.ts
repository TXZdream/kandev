import { afterEach, describe, expect, it, vi } from "vitest";
import { closeDesktopContext } from "./contextual-close";

const DIALOG_CONTENT_SLOT = "dialog-content";

function addOverlay(slot: string, zIndex = 50): HTMLElement {
  const element = document.createElement("div");
  element.dataset.slot = slot;
  element.dataset.state = "open";
  element.style.zIndex = String(zIndex);
  document.body.append(element);
  return element;
}

afterEach(() => {
  document.body.replaceChildren();
});

describe("closeDesktopContext", () => {
  it("dismisses only the topmost overlay", () => {
    const first = addOverlay(DIALOG_CONTENT_SLOT);
    const top = addOverlay("popover-content", 60);
    const firstEscape = vi.fn();
    const topEscape = vi.fn();
    first.addEventListener("keydown", firstEscape);
    top.addEventListener("keydown", topEscape);

    expect(closeDesktopContext(document)).toBe("overlay");

    expect(topEscape).toHaveBeenCalledOnce();
    expect(firstEscape).not.toHaveBeenCalled();
  });

  it("does not close an alert dialog or an underlying overlay", () => {
    const underlying = addOverlay(DIALOG_CONTENT_SLOT);
    const alert = addOverlay("alert-dialog-content", 60);
    const underlyingEscape = vi.fn();
    const alertEscape = vi.fn();
    underlying.addEventListener("keydown", underlyingEscape);
    alert.addEventListener("keydown", alertEscape);

    expect(closeDesktopContext(document)).toBe("blocked");

    expect(alertEscape).not.toHaveBeenCalled();
    expect(underlyingEscape).not.toHaveBeenCalled();
  });

  it("ignores an overlay that is already closing", () => {
    const overlay = addOverlay(DIALOG_CONTENT_SLOT);
    overlay.dataset.state = "closed";

    expect(closeDesktopContext(document)).toBe("none");
  });

  it("ignores open structural content that is not an overlay", () => {
    addOverlay("collapsible-content", 100);

    expect(closeDesktopContext(document)).toBe("none");
  });

  it("does not dismiss an overlay while an editable field has focus", () => {
    const overlay = addOverlay(DIALOG_CONTENT_SLOT);
    const escape = vi.fn();
    overlay.addEventListener("keydown", escape);
    const input = document.createElement("input");
    overlay.append(input);
    input.focus();

    expect(closeDesktopContext(document)).toBe("none");

    expect(escape).not.toHaveBeenCalled();
  });

  it("does nothing without an overlay", () => {
    expect(closeDesktopContext(document)).toBe("none");
  });
});
