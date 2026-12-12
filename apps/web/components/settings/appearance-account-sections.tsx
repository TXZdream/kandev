"use client";

import { useTranslation } from "react-i18next";
import { IconActivity, IconLayoutSidebar } from "@tabler/icons-react";
import { Separator } from "@kandev/ui/separator";
import type { AppearanceState } from "./appearance-settings-state";
import { SidebarHoverSettingsCard } from "./sidebar-hover-settings-card";
import { AppStatusBarSettingsCard } from "./app-status-bar-settings-card";
import { SettingsSection } from "./settings-section";
import { SystemMetricsSettingsCard } from "./system-metrics-settings-card";

export function AppearanceAccountSections({
  draft,
  saved,
  updateDraft,
}: {
  draft: AppearanceState;
  saved: AppearanceState;
  updateDraft: (patch: Partial<AppearanceState>) => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <Separator />
      <SettingsSection
        icon={<IconLayoutSidebar className="h-5 w-5" />}
        title={t("settings:sidebarHoverTitle")}
      >
        <SidebarHoverSettingsCard draft={draft} saved={saved} updateDraft={updateDraft} />
      </SettingsSection>
      <Separator />
      <SettingsSection
        icon={<IconActivity className="h-5 w-5" />}
        title={t("settings:statusBar")}
        description={t("settings:configureStatusBarVisibility")}
      >
        <AppStatusBarSettingsCard
          enabled={draft.appStatusBarEnabled}
          isDirty={draft.appStatusBarEnabled !== saved.appStatusBarEnabled}
          onChange={(appStatusBarEnabled) => updateDraft({ appStatusBarEnabled })}
        />
      </SettingsSection>

      <Separator />

      <SettingsSection
        icon={<IconActivity className="h-5 w-5" />}
        title={t("settings:resourceMetrics")}
        description={t("settings:configureBackendAndExecutionResourceSampling")}
      >
        <SystemMetricsSettingsCard
          showInTopbar={draft.showMetrics}
          isShowInTopbarDirty={draft.showMetrics !== saved.showMetrics}
          onShowInTopbarChange={(showMetrics) => updateDraft({ showMetrics })}
          simplified={draft.simplifiedMetrics}
          isSimplifiedDirty={draft.simplifiedMetrics !== saved.simplifiedMetrics}
          onSimplifiedChange={(simplifiedMetrics) => updateDraft({ simplifiedMetrics })}
        />
      </SettingsSection>
    </>
  );
}
