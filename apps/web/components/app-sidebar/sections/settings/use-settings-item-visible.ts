"use client";

import { useAppStore } from "@/components/state-provider";
import { useFeature } from "@/hooks/domains/features/use-feature";
import { useIsAdmin } from "@/hooks/domains/auth/use-is-admin";
import type { SettingsMenuItem } from "./settings-menu-sections";

/** Whether the current user has a page behind a gated settings row. */
export function useSettingsItemVisible(): (item: Pick<SettingsMenuItem, "requires">) => boolean {
  const authEnabled = useFeature("auth");
  const multiTenancyEnabled = useFeature("multiTenancy");
  const sshEnabled = useFeature("sshConnectionManager");
  const authMode = useAppStore((s) => s.auth.mode);
  const isAdmin = useIsAdmin();
  const showAccountItems = authEnabled && authMode === "enabled";
  const showUsersItem = authEnabled && isAdmin;
  // Only the instance operator can use the Organizations page, but that answer
  // costs a request, so the row is gated on the feature and the page itself
  // turns a non-operator away.
  const showOrganizationsItem = authEnabled && multiTenancyEnabled;

  return (item) => {
    if (item.requires === "account") return showAccountItems;
    if (item.requires === "users") return showUsersItem;
    if (item.requires === "sshConnections") return sshEnabled && isAdmin;
    if (item.requires === "organizations") return showOrganizationsItem;
    return true;
  };
}
