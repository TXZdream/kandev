import { useState } from "react";
import { createPortal } from "react-dom";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AssistantPanel,
  AssistantPanelProvider,
  useAssistantPanelSurface,
  type AssistantSurface,
} from "./assistant-panel-host";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/components/right-side-panel", () => ({
  RightSidePanel: ({
    open,
    main,
    children,
  }: {
    open: boolean;
    main: React.ReactNode;
    children: React.ReactNode;
  }) => (
    <div>
      {main}
      {open && <div data-testid="panel">{children}</div>}
    </div>
  ),
}));

const closes: AssistantSurface[] = [];

function Surface({ surface }: { surface: AssistantSurface }) {
  const [open, setOpen] = useState(false);
  const slot = useAssistantPanelSurface(surface, open, () => {
    closes.push(surface);
    setOpen(false);
  });
  return (
    <>
      <button type="button" data-testid={`open-${surface}`} onClick={() => setOpen(true)} />
      {slot && createPortal(<div data-testid={`body-${surface}`} />, slot)}
    </>
  );
}

function mount() {
  return render(
    <AssistantPanelProvider>
      <AssistantPanel>
        <Surface surface="chat" />
        <Surface surface="copilot" />
      </AssistantPanel>
    </AssistantPanelProvider>,
  );
}

afterEach(() => {
  cleanup();
  closes.length = 0;
});

describe("AssistantPanel", () => {
  it("stays closed until a surface opens, then shows only that surface", () => {
    mount();
    expect(screen.queryByTestId("panel")).toBeNull();

    fireEvent.click(screen.getByTestId("open-chat"));

    expect(screen.getByTestId("body-chat")).toBeTruthy();
    expect(screen.queryByTestId("body-copilot")).toBeNull();
  });

  it("closes the current surface through its own close path when another opens", () => {
    mount();
    fireEvent.click(screen.getByTestId("open-chat"));

    act(() => fireEvent.click(screen.getByTestId("open-copilot")));

    expect(closes).toEqual(["chat"]);
    expect(screen.queryByTestId("body-chat")).toBeNull();
    expect(screen.getByTestId("body-copilot")).toBeTruthy();
  });
});
