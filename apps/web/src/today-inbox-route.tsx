import { lazy, Suspense } from "react";
import { RouteLoading } from "./spa-route-chrome";

const TodayInboxPageClient = lazy(() =>
  import("@/app/today/today-inbox-page-client").then((mod) => ({
    default: mod.TodayInboxPageClient,
  })),
);

export function TodayInboxRoute() {
  return (
    <Suspense fallback={<RouteLoading routeNameKey="today:title" />}>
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
