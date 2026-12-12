"use client";

import { formatTimeDistance } from "@/lib/i18n/date-locale";
import type { SentryLevel, SentryStatus } from "@/lib/types/sentry";

// Sentry encodes issue counters in base32 and accepts O, I, and L as aliases.
export const SENTRY_SHORT_ID_RE = /^[A-Z][A-Z0-9_-]*-[0-9A-TV-Z]+$/i;
export const SENTRY_SHORT_ID_EXTRACT_RE = /\b[A-Z][A-Z0-9_-]*-[0-9A-TV-Z]+(?![A-Z0-9_-])/i;

export function extractSentryShortId(input: string | undefined | null): string | null {
  if (!input) return null;
  const normalized = input.toUpperCase();
  const issuePath = normalized.match(/\/ISSUES(?:\/([^/?#]*)|(?=[?#]|$))/);
  if (issuePath) {
    const issueId = issuePath[1] ?? "";
    return SENTRY_SHORT_ID_RE.test(issueId) ? issueId : null;
  }
  const match = normalized.match(SENTRY_SHORT_ID_EXTRACT_RE);
  return match ? match[0] : null;
}

export function levelBadgeClass(level: SentryLevel | undefined): string {
  switch (level) {
    case "fatal":
      return "bg-red-500/15 text-red-700 dark:text-red-400 border-red-500/30";
    case "error":
      return "bg-orange-500/15 text-orange-700 dark:text-orange-400 border-orange-500/30";
    case "warning":
      return "bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30";
    case "info":
      return "bg-blue-500/15 text-blue-700 dark:text-blue-400 border-blue-500/30";
    case "debug":
      return "bg-muted text-muted-foreground border-muted-foreground/30";
    default:
      return "";
  }
}

export function statusBadgeClass(status: SentryStatus | undefined): string {
  switch (status) {
    case "unresolved":
      return "bg-red-500/10 text-red-700 dark:text-red-400 border-red-500/30";
    case "resolved":
      return "bg-green-500/15 text-green-700 dark:text-green-400 border-green-500/30";
    case "ignored":
      return "bg-muted text-muted-foreground border-muted-foreground/30";
    default:
      return "";
  }
}

// Alias of the one canonical distance formatter, kept under this module's
// historical name so existing consumers and their imports are unchanged.
// Callers inside React should pass `useDateLocale()` so the value re-renders
// when a lazily loaded locale lands; the default keeps other callers correct.
export const formatRelative = formatTimeDistance;

// Backend wraps Sentry errors as `sentry api: status N: …`. 401/403 mean the
// token is invalid; everything else is propagated verbatim.
const AUTH_STATUS_RE = /\bstatus (?:401|403)\b/i;

export function isSentryAuthError(error: string): boolean {
  return AUTH_STATUS_RE.test(error);
}
