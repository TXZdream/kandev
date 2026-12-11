import { IconPlugConnected } from "@tabler/icons-react";
import {
  AGENTS_SETTINGS_HREF,
  EXECUTORS_SETTINGS_HREF,
  EXTERNAL_MCP_SETTINGS_HREF,
  PLUGINS_SETTINGS_HREF,
  PROMPTS_SETTINGS_HREF,
  SECRETS_SETTINGS_HREF,
  SYSTEM_ABOUT_SETTINGS_HREF,
  SYSTEM_DATA_STORAGE_SETTINGS_HREF,
  SYSTEM_STATUS_SETTINGS_HREF,
  SYSTEM_STORAGE_SETTINGS_HREF,
  UTILITY_AGENTS_SETTINGS_HREF,
  WORKSPACES_SETTINGS_HREF,
} from "@/lib/settings-discovery/catalog";
export { SYSTEM_SETUP_PATH as SYSTEM_SETUP_HREF } from "@/lib/settings/settings-return-navigation";
import {
  SETTINGS_MENU_SECTIONS,
  type SettingsMenuItem,
} from "@/components/app-sidebar/sections/settings/settings-menu-sections";

export const INTEGRATIONS_SETTINGS_HREF = "/settings/integrations";

export type SystemSetupSection = {
  id: string;
  labelKey: string;
  items: SettingsMenuItem[];
};

const INTEGRATIONS_ITEM: SettingsMenuItem = {
  href: INTEGRATIONS_SETTINGS_HREF,
  labelKey: "common:integrations",
  icon: IconPlugConnected,
};

const MENU_ITEMS = new Map(
  SETTINGS_MENU_SECTIONS.flatMap((section) => section.items).map((item) => [item.href, item]),
);

function items(...hrefs: string[]): SettingsMenuItem[] {
  return hrefs.map((href) => {
    const item = href === INTEGRATIONS_SETTINGS_HREF ? INTEGRATIONS_ITEM : MENU_ITEMS.get(href);
    if (!item) throw new Error(`System Setup references unknown settings page ${href}`);
    return item;
  });
}

function sectionItems(id: string): SettingsMenuItem[] {
  return SETTINGS_MENU_SECTIONS.find((section) => section.id === id)?.items ?? [];
}

const ADMIN_SYSTEM_HREFS = new Set([
  SYSTEM_STATUS_SETTINGS_HREF,
  "/settings/system/feature-toggles",
  SYSTEM_ABOUT_SETTINGS_HREF,
]);

/**
 * System Setup groups every settings page on one page, one level deep:
 * installation-level configuration first, then personal, workspace, and
 * administration pages. Rows reuse the settings menu items so labels, icons,
 * and access gating have one source.
 */
export const SYSTEM_SETUP_SECTIONS: SystemSetupSection[] = [
  {
    id: "agents",
    labelKey: "settings:systemSetupAgents",
    items: items(
      AGENTS_SETTINGS_HREF,
      UTILITY_AGENTS_SETTINGS_HREF,
      PROMPTS_SETTINGS_HREF,
      SECRETS_SETTINGS_HREF,
    ),
  },
  {
    id: "connections",
    labelKey: "settings:systemSetupConnections",
    items: items(INTEGRATIONS_SETTINGS_HREF, EXTERNAL_MCP_SETTINGS_HREF, PLUGINS_SETTINGS_HREF),
  },
  { id: "executors", labelKey: "common:executors", items: items(EXECUTORS_SETTINGS_HREF) },
  {
    id: "updates",
    labelKey: "settings:systemSetupUpdates",
    items: items(
      "/settings/system/updates",
      SYSTEM_DATA_STORAGE_SETTINGS_HREF,
      SYSTEM_STORAGE_SETTINGS_HREF,
    ),
  },
  { id: "preferences", labelKey: "settings:preferences", items: sectionItems("preferences") },
  { id: "workspace", labelKey: "common:workspaces", items: items(WORKSPACES_SETTINGS_HREF) },
  {
    id: "administration",
    labelKey: "settings:systemSetupAdministration",
    items: [
      ...sectionItems("access"),
      ...sectionItems("system").filter((item) => ADMIN_SYSTEM_HREFS.has(item.href)),
    ],
  },
];
