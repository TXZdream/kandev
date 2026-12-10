"use client";

import type { RefObject } from "react";
import { useTranslation } from "react-i18next";
import { useAppStore } from "@/components/state-provider";
import { PRAttentionSection } from "@/components/needs-you-inbox/pr-attention-section";
import { FailedInboxRow } from "@/components/needs-you-inbox/failed-inbox-row";
import { NeedsYouInboxRowWithLateAnswer } from "@/components/needs-you-inbox/needs-you-inbox-row-with-late-answer";
import { useFailedInboxController } from "@/hooks/domains/failed-inbox/use-failed-inbox-controller";
import { selectAttentionCount } from "@/lib/needs-you-inbox/attention-count";
import { selectNeedsYouInboxBundles } from "@/lib/state/slices/needs-you-inbox/selectors";
import { selectFailedInboxRows } from "@/lib/state/slices/failed-inbox/selectors";
import { TodayEmptyLine, TodayGroup, TodayRowList } from "./today-group";

/**
 * Everything waiting on the user: unanswered questions and failed tasks in
 * one list, then pull requests that need attention in their own section.
 */
export function TodayNeedsYou({ allocationRef }: { allocationRef: RefObject<HTMLElement | null> }) {
  const { t } = useTranslation();
  useFailedInboxController("failed");
  const bundles = useAppStore(selectNeedsYouInboxBundles);
  const failedRows = useAppStore(selectFailedInboxRows);
  const attentionCount = useAppStore(selectAttentionCount);
  const count = attentionCount + failedRows.length;
  const hasRows = bundles.length > 0 || failedRows.length > 0;

  return (
    <TodayGroup id="needs-you" title={t("today:needsYou")} count={count}>
      {hasRows && (
        <TodayRowList testId="today-needs-you-list">
          {bundles.map((bundle) => (
            <NeedsYouInboxRowWithLateAnswer
              key={bundle.pending_id}
              bundle={bundle}
              allocationRef={allocationRef}
            />
          ))}
          {failedRows.map((row) => (
            <FailedInboxRow key={row.task_id} row={row} />
          ))}
        </TodayRowList>
      )}
      <PRAttentionSection />
      {count === 0 && <TodayEmptyLine>{t("today:nothingNeedsYou")}</TodayEmptyLine>}
    </TodayGroup>
  );
}
