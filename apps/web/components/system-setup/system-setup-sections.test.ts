import { describe, expect, it } from "vitest";
import { SETTINGS_MENU_SECTIONS } from "@/components/app-sidebar/sections/settings/settings-menu-sections";
import { INTEGRATIONS_SETTINGS_HREF, SYSTEM_SETUP_SECTIONS } from "./system-setup-sections";

describe("SYSTEM_SETUP_SECTIONS", () => {
  const setupHrefs = SYSTEM_SETUP_SECTIONS.flatMap((section) => section.items.map((i) => i.href));

  it("lists every settings menu page exactly once, plus Integrations", () => {
    const menuHrefs = SETTINGS_MENU_SECTIONS.flatMap((section) => section.items.map((i) => i.href));
    expect([...setupHrefs].sort()).toEqual([...menuHrefs, INTEGRATIONS_SETTINGS_HREF].sort());
  });

  it("puts installation-level configuration first", () => {
    expect(SYSTEM_SETUP_SECTIONS.slice(0, 4).map((section) => section.id)).toEqual([
      "agents",
      "connections",
      "executors",
      "updates",
    ]);
  });
});
