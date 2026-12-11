export const SYSTEM_SETUP_PATH = "/system-setup";

export function isSettingsRoute(pathname: string | null): boolean {
  return pathname === "/settings" || Boolean(pathname?.startsWith("/settings/"));
}

/** Settings pages and the System Setup index that opens them share one visit. */
export function isConfigurationRoute(pathname: string | null): boolean {
  return pathname === SYSTEM_SETUP_PATH || isSettingsRoute(pathname);
}

export function settingsReturnHref(
  current: string | null,
  fromHref: string,
  toHref: string,
): string | null {
  const pathname = (href: string) => href.split(/[?#]/, 1)[0];
  if (!isConfigurationRoute(pathname(toHref))) return null;
  if (isConfigurationRoute(pathname(fromHref))) return current;
  return fromHref.startsWith("/") && !fromHref.startsWith("//") ? fromHref : null;
}
