import type { i18n as I18n } from "i18next";
import { i18n } from "@/lib/i18n";
import { pluginTranslationNamespace } from "@/lib/plugins/plugin-translations";
import type { PluginTaskPanelRegistration } from "@/lib/plugins/registry-registration-types";

/** Stable id of a plugin task panel: `plugin:<pluginId>:<panelKey>`. */
export function pluginPanelId(pluginId: string, panelKey: string): string {
  return `plugin:${pluginId}:${panelKey}`;
}

/** Resolves plugin-owned panel copy in its namespace, falling back to the English title. */
export function resolveTaskPanelTitle(
  registration: PluginTaskPanelRegistration,
  translator: Pick<I18n, "t"> = i18n,
): string {
  if (!registration.titleKey) return registration.title;
  return translator.t(registration.titleKey, {
    ns: pluginTranslationNamespace(registration.pluginId),
    defaultValue: registration.title,
  });
}
