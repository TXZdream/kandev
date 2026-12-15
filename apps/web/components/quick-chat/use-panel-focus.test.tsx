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

const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));

describe("usePanelFocus", () => {
  afterEach(cleanup);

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
