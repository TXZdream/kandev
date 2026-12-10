"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useTranslation } from "react-i18next";
import { RightSidePanel } from "@/components/right-side-panel";
import { useAssistantPanelWidth } from "./use-assistant-panel-width";

/** A conversation that renders into the shell's one assistant panel. */
export type AssistantSurface = "chat" | "copilot";

type HostValue = {
  active: AssistantSurface | null;
  slot: HTMLElement | null;
  setSlot: (slot: HTMLElement | null) => void;
  closeActive: () => void;
  show: (surface: AssistantSurface) => void;
  hide: (surface: AssistantSurface) => void;
  registerClose: (surface: AssistantSurface, close: () => void) => () => void;
};

const AssistantPanelContext = createContext<HostValue | null>(null);

function useHostValue() {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [active, setActive] = useState<AssistantSurface | null>(null);
  const closers = useRef(new Map<AssistantSurface, () => void>());
  const activeRef = useRef(active);
  activeRef.current = active;

  const show = useCallback((surface: AssistantSurface) => {
    const previous = activeRef.current;
    if (previous === surface) return;
    if (previous) closers.current.get(previous)?.();
    activeRef.current = surface;
    setActive(surface);
  }, []);

  const hide = useCallback((surface: AssistantSurface) => {
    if (activeRef.current !== surface) return;
    activeRef.current = null;
    setActive(null);
  }, []);

  const registerClose = useCallback((surface: AssistantSurface, close: () => void) => {
    closers.current.set(surface, close);
    return () => {
      if (closers.current.get(surface) === close) closers.current.delete(surface);
    };
  }, []);

  const closeActive = useCallback(() => {
    const current = activeRef.current;
    if (current) closers.current.get(current)?.();
  }, []);

  return useMemo<HostValue>(
    () => ({ active, slot, setSlot, closeActive, show, hide, registerClose }),
    [active, slot, closeActive, show, hide, registerClose],
  );
}

/**
 * Owns which conversation holds the shell's one assistant panel. At most one
 * surface owns it; showing one closes the other through its own close path.
 */
export function AssistantPanelProvider({ children }: { children: ReactNode }) {
  const value = useHostValue();
  return <AssistantPanelContext.Provider value={value}>{children}</AssistantPanelContext.Provider>;
}

/**
 * The assistant panel frame around the page. It sits beside the page on
 * desktop and covers the viewport on phones, and it belongs to the shell so it
 * stays open across route changes. Surfaces portal into it, so each surface
 * handles its own Escape: React events follow the portal's owner, not this frame.
 */
export function AssistantPanel({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const host = useContext(AssistantPanelContext);
  const { widthPx, updateWidth } = useAssistantPanelWidth();
  if (!host) return <>{children}</>;
  return (
    <RightSidePanel
      open={host.active !== null}
      onClose={host.closeActive}
      widthPx={widthPx}
      onWidthChange={updateWidth}
      backdropLabel={t("common:assistantClose")}
      mainSizing="fluid"
      mobileFullScreen
      panelTestId="assistant-panel"
      main={children}
    >
      <div ref={host.setSlot} className="flex h-full min-h-0 flex-col" />
    </RightSidePanel>
  );
}

/**
 * Claims the assistant panel while `open` and returns the element to portal
 * into, or null while another surface owns it or no host is mounted.
 */
export function useAssistantPanelSurface(
  surface: AssistantSurface,
  open: boolean,
  close: () => void,
): HTMLElement | null {
  const host = useContext(AssistantPanelContext);
  const show = host?.show;
  const hide = host?.hide;
  const registerClose = host?.registerClose;

  useEffect(() => registerClose?.(surface, close), [registerClose, surface, close]);
  useEffect(() => {
    if (open) show?.(surface);
    else hide?.(surface);
  }, [open, show, hide, surface]);
  useEffect(() => () => hide?.(surface), [hide, surface]);

  return host && host.active === surface ? host.slot : null;
}
