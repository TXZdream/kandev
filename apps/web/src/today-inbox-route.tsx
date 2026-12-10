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
