"use client";

import { useNavContext } from "@/hooks/use-app-destinations";
import { useOfficeModeState } from "@/hooks/use-in-office";
import { homeDestinationHref } from "@/lib/navigation/core-destinations";

export type HomeAffordance = {
  mode: "none" | "phone";
  href: string;
};

/**
 * The one rule for whether a page shows a home crumb and where it leads.
 *
 * - `none` while the workspace mode is still unknown — there is no home to
 *   point at yet.
 * - `phone` otherwise — below `md` the sidebar is hidden entirely.
 *
 * The href comes from the navigation manifest's home entry, so it follows the
 * active workspace and lands on the office dashboard inside Office.
 */
export function useHomeAffordance(): HomeAffordance {
  const ctx = useNavContext();
  const workspaceMode = useOfficeModeState();
  if (workspaceMode === "unknown") return { mode: "none", href: "" };
  return { mode: "phone", href: homeDestinationHref(ctx) };
}
