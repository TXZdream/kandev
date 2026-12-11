"use client";

import { IconLayoutSidebar } from "@tabler/icons-react";
import { Separator } from "@kandev/ui/separator";
import { useTranslation } from "react-i18next";
import { SettingsPageHeader } from "@/components/settings/settings-typography";
import { SettingsGroup } from "@/components/settings/settings-group";
import { SidebarPresentationSettings } from "./sidebar-presentation-settings";
import { SidebarLayoutEditor } from "./sidebar-layout-editor";

/** Sidebar presentation and navigation customization for the current user. */
export function SidebarSettingsPage() {
  const { t } = useTranslation();
  return (
    <div className="min-w-0 space-y-6" data-testid="settings-layouts-sidebar">
      <SettingsPageHeader
        title={
          <span className="flex items-center gap-2">
            <IconLayoutSidebar className="h-5 w-5" />
            {t("settings:sidebar")}
          </span>
        }
        description={t("settings:sidebarDescription")}
      />
      <Separator />
      <SidebarPresentationSettings />
      <SettingsGroup title={t("settings:sidebarNavigation")} contentClassName="p-0 divide-y-0">
        <SidebarLayoutEditor embedded />
      </SettingsGroup>
    </div>
  );
}
