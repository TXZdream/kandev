import { useState } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { usePanelFocus } from "./use-panel-focus";

function Panel({ step }: { step: "setup" | "chat" }) {
  const [frame, setFrame] = useState<HTMLElement | null>(null);
  usePanelFocus(frame);
  return (
    <div>
      <button type="button">outside</button>
      <section ref={setFrame} tabIndex={-1}>
        {step === "setup" ? <input aria-label="setup" /> : <textarea aria-label="chat" />}
      </section>
    </div>
  );
}

function PanelWithFileInput() {
  const [frame, setFrame] = useState<HTMLElement | null>(null);
  usePanelFocus(frame);
  return (
    <section ref={setFrame} tabIndex={-1}>
      <input type="file" className="hidden" tabIndex={-1} aria-label="attach" />
      <textarea aria-label="chat" />
    </section>
  );
}

const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));

describe("usePanelFocus", () => {
  afterEach(cleanup);

  it("skips a hidden file input and focuses the composer", () => {
    render(<PanelWithFileInput />);
    expect(document.activeElement).toBe(screen.getByLabelText("chat"));
  });

  it("moves focus to the new input when the focused content is replaced", async () => {
    const { rerender } = render(<Panel step="setup" />);
    expect(document.activeElement).toBe(screen.getByLabelText("setup"));
    rerender(<Panel step="chat" />);
    await settle();
    expect(document.activeElement).toBe(screen.getByLabelText("chat"));
  });

  it("does not pull focus back after the user leaves the panel", async () => {
    const { rerender } = render(<Panel step="setup" />);
    act(() => screen.getByLabelText("setup").blur());
    await settle();
    rerender(<Panel step="chat" />);
    await settle();
    expect(document.activeElement).toBe(document.body);
  });
});
