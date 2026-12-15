import { lazy, Suspense, useEffect, useState } from "react";
import { FirstRunOnboarding } from "@/components/first-run-onboarding";
import { useAppStore } from "@/components/state-provider";
import { useInOffice } from "@/hooks/use-in-office";
import { linkToOfficeHome } from "@/lib/links";
import { getRecentTasks } from "@/lib/recent-tasks";
import { useRouter, useSearchParams } from "@/lib/routing/client-router";
import { resolveStartupHref } from "@/lib/startup-page";
import { RouteLoading } from "./spa-route-chrome";

const TodayInboxPageClient = lazy(() =>
  import("@/app/today/today-inbox-page-client").then((mod) => ({
    default: mod.TodayInboxPageClient,
  })),
);

/** Where "/" goes instead of Today: the Office home, or the saved startup page. */
function useHomeRedirectHref(): string | null {
  const searchParams = useSearchParams();
  const inOffice = useInOffice();
  const workspaceId = useAppStore((state) => state.workspaces.activeId);
  const startupPage = useAppStore((state) => state.userSettings.startupPage);
  const [recentTasks] = useState(getRecentTasks);
  if (inOffice) return linkToOfficeHome({ workspaceId: workspaceId ?? undefined });
  return resolveStartupHref({ startupPage, workspaceId, recentTasks, searchParams });
}

export function TodayInboxRoute() {
  const router = useRouter();
  const redirectHref = useHomeRedirectHref();
  useEffect(() => {
    if (redirectHref) router.replace(redirectHref);
  }, [redirectHref, router]);
  if (redirectHref) return <RouteLoading routeNameKey="today:title" />;
  return (
    <Suspense fallback={<RouteLoading routeNameKey="today:title" />}>
      <FirstRunOnboarding />
      <TodayInboxPageClient />
    </Suspense>
  );
}

const ChangeHistoryPageClient = lazy(() =>
  import("@/app/today/change-history-page-client").then((mod) => ({
    default: mod.ChangeHistoryPageClient,
  })),
);

export function ChangeHistoryRoute() {
  return (
    <Suspense fallback={<RouteLoading routeNameKey="today:changeHistory" />}>
      <ChangeHistoryPageClient />
    </Suspense>
  );
}
