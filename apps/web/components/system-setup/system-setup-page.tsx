"use client";

import { useState } from "react";
import { IconChevronRight } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import Link from "@/components/routing/app-link";
import { PageShell } from "@/components/page-shell";
import { PluginSlot } from "@/components/plugins/plugin-slot";
import { SettingsCloseButton } from "@/components/settings/settings-close-button";
import { SettingsSearch } from "@/components/app-sidebar/sections/settings/settings-search";
import { useSettingsDiscovery } from "@/hooks/domains/settings/use-settings-discovery";
import { useSettingsItemVisible } from "@/components/app-sidebar/sections/settings/use-settings-item-visible";
import type { SettingsMenuItem } from "@/components/app-sidebar/sections/settings/settings-menu-sections";
import { SYSTEM_SETUP_SECTIONS, type SystemSetupSection } from "./system-setup-sections";

/** One page that opens every configuration page with no in-place home. */
export function SystemSetupPage() {
  const { t } = useTranslation();
  const itemVisible = useSettingsItemVisible();
  const discoveryItems = useSettingsDiscovery();
  const [query, setQuery] = useState("");

  return (
    <PageShell
      title={t("settings:systemSetupTitle")}
      showStatusTrigger={false}
      showNavTrigger={false}
      className="h-14 md:h-10"
      actions={<SettingsCloseButton />}
      contentTestId="system-setup"
      contentClassName="p-4 pb-[calc(2rem_+_env(safe-area-inset-bottom))]"
    >
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
        <div>
          <SettingsSearch
            items={discoveryItems}
            query={query}
            onQueryChange={setQuery}
            onSelect={() => setQuery("")}
            layout="page"
          />
        </div>
        {!query.trim() &&
          SYSTEM_SETUP_SECTIONS.map((section) => {
            const items = section.items.filter(itemVisible);
            if (items.length === 0) return null;
            return <SystemSetupGroup key={section.id} section={section} items={items} />;
          })}
      </div>
    </PageShell>
  );
}

function SystemSetupGroup({
  section,
  items,
}: {
  section: SystemSetupSection;
  items: SettingsMenuItem[];
}) {
  const { t } = useTranslation();
  const headingId = `system-setup-${section.id}`;
  return (
    <section id={section.id} aria-labelledby={headingId} data-testid={headingId}>
      <h2 id={headingId} className="mb-2 px-1 text-xs font-medium text-muted-foreground">
        {t(section.labelKey)}
      </h2>
      <ul className="divide-y divide-border/70 overflow-hidden rounded-lg border border-border/70 bg-card">
        {items.map((item) => (
          <li key={item.href}>
            <SystemSetupRow item={item} />
          </li>
        ))}
      </ul>
      {/* Plugins may add rows of their own next to Connections. */}
      {section.id === "connections" && <PluginSlot name="settings-nav" />}
    </section>
  );
}

function SystemSetupRow({ item }: { item: SettingsMenuItem }) {
  const { t } = useTranslation();
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      className="flex min-h-10 cursor-pointer items-center gap-3 px-3 text-sm hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring max-md:min-h-12 [@media(pointer:coarse)]:min-h-12"
      data-testid="system-setup-row"
      data-href={item.href}
    >
      <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate">{t(item.labelKey)}</span>
      <IconChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    </Link>
  );
}
