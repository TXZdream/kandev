import { useAppStore } from "@/components/state-provider";
import { useOfficeModeState } from "@/hooks/use-in-office";

/** Read and edit the same defaults until the workspace has an explicit layout. */
export function useSidebarMenuMode(mobile: boolean) {
  const inOffice = useOfficeModeState() === "office";
  const threadsHome = useAppStore((state) => state.userSettings.startupPage === "threads");
  return { inOffice, fullMenu: mobile || inOffice || threadsHome };
}
