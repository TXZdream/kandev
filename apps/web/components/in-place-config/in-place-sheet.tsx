"use client";

import type { ReactNode } from "react";
import { IconX } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { Button } from "@kandev/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@kandev/ui/sheet";
import { useResponsiveBreakpoint } from "@/hooks/use-responsive-breakpoint";

export function PanelCloseButton({ testId, onClose }: { testId: string; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="size-8 shrink-0 cursor-pointer max-md:size-11 [@media(pointer:coarse)]:size-11"
      aria-label={t("common:close")}
      onClick={onClose}
      data-testid={`${testId}-close`}
    >
      <IconX className="size-4" aria-hidden="true" />
    </Button>
  );
}

/**
 * An overlay over the current route: a right sheet on desktop, a bottom sheet
 * on a phone. The route underneath stays mounted, so closing keeps its scroll,
 * selection, and unsent text.
 */
export function InPlaceSheet({
  open,
  onClose,
  title,
  testId,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  testId: string;
  children: ReactNode;
}) {
  const { isMobile } = useResponsiveBreakpoint();
  return (
    <Sheet open={open} onOpenChange={(next) => !next && onClose()}>
      <SheetContent
        side={isMobile ? "bottom" : "right"}
        className="flex flex-col gap-0 p-0 data-[side=bottom]:h-[calc(100dvh-48px)] data-[side=right]:w-[min(560px,90vw)] data-[side=right]:sm:max-w-none"
        data-testid={testId}
        showCloseButton={false}
      >
        <SheetHeader className="flex-row items-center justify-between gap-2 border-b border-border/70 py-2 pr-2 pl-4">
          <SheetTitle className="min-w-0 truncate text-sm">{title}</SheetTitle>
          <PanelCloseButton testId={testId} onClose={onClose} />
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col overflow-auto p-2">{children}</div>
      </SheetContent>
    </Sheet>
  );
}
