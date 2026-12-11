"use client";

import { IconX } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { Button } from "@kandev/ui/button";
import { useAppStore } from "@/components/state-provider";
import { useFeature } from "@/hooks/domains/features/use-feature";
import { useRouter } from "@/lib/routing/client-router";
import { workspaceHomeHref } from "@/lib/navigation/workspace-home";
import { useSettingsReturnHref } from "./settings-navigation-provider";

export function SettingsCloseButton() {
  const { t } = useTranslation();
  const router = useRouter();
  const returnHref = useSettingsReturnHref();
  const workspace = useAppStore((s) =>
    s.workspaces.items.find((item) => item.id === s.workspaces.activeId),
  );
  const startupPage = useAppStore((s) => s.userSettings.startupPage);
  // With System Setup there is no sidebar gear to leave Settings by.
  const systemSetup = useFeature("todayInbox");

  return (
    <Button
      variant="ghost"
      size="icon"
      className={`size-11 shrink-0 cursor-pointer ${systemSetup ? "md:size-8" : "md:hidden"}`}
      aria-label={t("sidebar:closeSettings")}
      data-testid="settings-close-button"
      onClick={() => router.push(returnHref ?? workspaceHomeHref(workspace, startupPage))}
    >
      <IconX className="size-4" />
    </Button>
  );
}
