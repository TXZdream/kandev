import { afterEach, describe, expect, it, vi } from "vitest";
import type { i18n as I18n } from "i18next";
import { pluginRegistry } from "@/lib/plugins/registry";
import { pluginPanelId, resolveTaskPanelTitle } from "./task-panel-identity";

afterEach(() => {
  pluginRegistry.unregisterPlugin("plugin-a");
});

describe("pluginPanelId", () => {
  it("joins the plugin id and panel key", () => {
    expect(pluginPanelId("kandev-plugin-notes", "notes")).toBe("plugin:kandev-plugin-notes:notes");
  });
});

describe("resolveTaskPanelTitle", () => {
  it("uses the plugin namespace and falls back to the canonical English title", () => {
    function Notes() {
      return null;
    }
    pluginRegistry.forPlugin("plugin-a").registerTaskPanel({
      id: "notes",
      title: "Notes",
      titleKey: "panels.notes",
      Component: Notes,
    });
    const registration = pluginRegistry.getTaskPanel("plugin-a", "notes");
    if (!registration) throw new Error("panel registration missing");
    const translate = vi.fn(() => "Notas");

    expect(
      resolveTaskPanelTitle(registration, {
        t: translate as unknown as I18n["t"],
      }),
    ).toBe("Notas");
    expect(translate).toHaveBeenCalledWith("panels.notes", {
      ns: "plugin-plugin-a",
      defaultValue: "Notes",
    });
  });
});
