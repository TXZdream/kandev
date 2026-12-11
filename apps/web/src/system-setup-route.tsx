import { SystemSetupPage } from "@/components/system-setup/system-setup-page";
import { useFeature } from "@/hooks/domains/features/use-feature";
import { SettingsRedirect } from "./settings-route-helpers";

/** System Setup ships with the command center; without it Settings stays the entry. */
export function SystemSetupRoute() {
  const enabled = useFeature("todayInbox");
  if (!enabled) return <SettingsRedirect to="/settings" />;
  return <SystemSetupPage />;
}
