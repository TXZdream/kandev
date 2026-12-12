"use client";

import { useId, useState } from "react";
import Link from "@/components/routing/app-link";
import { Button } from "@kandev/ui/button";
import { IconChevronDown, IconChevronRight, IconPlugConnected } from "@tabler/icons-react";
import { DestinationRows } from "@/components/navigation/destination-rows";
import { useAppDestinations } from "@/hooks/use-app-destinations";
import { useAppStore } from "@/components/state-provider";
import { workspaceSettingsHref } from "@/lib/settings/workspace-settings-tabs";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import type { ResolvedDestination } from "@/lib/navigation/types";

type MobileIntegrationsSectionProps = {
  onNavigate: () => void;
  showSetup?: boolean;
  collapsible?: boolean;
  includePlugins?: boolean;
  pluginDestinations?: ResolvedDestination[];
  omitDestinations?: string[];
};
const INTEGRATIONS_LABEL = "common:integrations";

/**
 * Mobile counterpart to the desktop sidebar Integrations section: the
 * hamburger-sheet surface that exposes the first-party integration links plus
 * any plugin-registered nav items targeting this section
 * (`registerNavItem({ section: "integrations" })`), matching the desktop
 * `IntegrationsSection`. Both come from the navigation manifest, so the two
 * surfaces cannot drift apart.
 */
export function MobileIntegrationsSection({
  onNavigate,
  showSetup = false,
  collapsible = false,
  includePlugins,
  pluginDestinations,
  omitDestinations,
}: MobileIntegrationsSectionProps) {
  const { t } = useTranslation();
  const resolved = useAppDestinations("mobileMenu", "integrations");
  const grouped = pluginDestinations
    ? [...resolved.filter((item) => item.source !== "plugin"), ...pluginDestinations]
    : resolved;
  const destinations = grouped.filter(
    (destination) =>
      (includePlugins !== false || destination.source !== "plugin") &&
      !omitDestinations?.includes(destination.id),
  );
  const [expanded, setExpanded] = useState(false);
  const bodyId = useId();

  if (destinations.length === 0 && !showSetup) return null;

  return (
    <div className={showSetup ? "space-y-2 border-t border-border pt-2" : "space-y-3"}>
      {collapsible ? (
        <Button
          variant="ghost"
          className="cursor-pointer h-11 w-full justify-start gap-2 px-0 text-sm font-medium hover:bg-transparent aria-expanded:bg-transparent"
          aria-expanded={expanded}
          aria-controls={bodyId}
          onClick={() => setExpanded(!expanded)}
        >
          {t(INTEGRATIONS_LABEL)}
          {expanded ? (
            <IconChevronDown className="size-3.5 text-muted-foreground" />
          ) : (
            <IconChevronRight className="size-3.5 text-muted-foreground" />
          )}
        </Button>
      ) : (
        <div className="text-sm font-medium">{t(INTEGRATIONS_LABEL)}</div>
      )}
      {(!collapsible || expanded) && (
        <div
          id={bodyId}
          className={
            collapsible
              ? "divide-y divide-border/60 overflow-hidden rounded-xl border border-border/70 bg-muted/20"
              : "space-y-3"
          }
        >
          <DestinationRows
            destinations={destinations}
            onNavigate={onNavigate}
            pluginTestIdPrefix="plugin-nav-item-"
            showChevron={collapsible}
            className={
              collapsible
                ? "rounded-none border-0 bg-transparent px-3 shadow-none aria-[current=page]:bg-primary/10"
                : undefined
            }
          />
          {showSetup && (
            <MobileIntegrationSettingsLink onNavigate={onNavigate} grouped={collapsible} />
          )}
        </div>
      )}
    </div>
  );
}

function MobileIntegrationSettingsLink({
  onNavigate,
  grouped,
}: {
  onNavigate: () => void;
  grouped: boolean;
}) {
  const { t } = useTranslation();
  const workspaceId = useAppStore((state) => state.workspaces.activeId);
  return (
    <Button
      asChild
      variant="outline"
      className={cn(
        "cursor-pointer h-11 w-full justify-start gap-3 px-3 text-sm",
        grouped && "rounded-none border-0 bg-transparent shadow-none",
      )}
    >
      <Link
        href={
          workspaceId ? workspaceSettingsHref(workspaceId, "integrations") : "/settings/workspaces"
        }
        onClick={onNavigate}
        data-testid="mobile-integration-settings"
      >
        <IconPlugConnected className="size-4 shrink-0" />
        <span className="min-w-0 flex-1 truncate text-left">{t("common:integrationSettings")}</span>
        {grouped && (
          <IconChevronRight
            className="size-3.5 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
        )}
      </Link>
    </Button>
  );
}
