"use client";

import { Separator } from "@kandev/ui/separator";
import { useTranslation } from "react-i18next";
import { TerminalSettings } from "@/components/settings/terminal-settings";
import { SettingsPageHeader } from "@/components/settings/settings-typography";

/** Terminal: the shell agents run with and the CLI terminal's font. */
export function TerminalSettingsPage() {
  const { t } = useTranslation();
  return (
    <div className="space-y-8">
      <SettingsPageHeader
        title={t("settings:terminal")}
        description={t("settings:configureTerminalAppearanceAndBehavior")}
      />
      <Separator />
      <div className="min-w-0" data-settings-page-content="true">
        <TerminalSettings />
      </div>
    </div>
  );
}
