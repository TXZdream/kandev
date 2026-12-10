"use client";

import type { RefObject } from "react";
import type { ClarificationInboxBundle } from "@/lib/types/clarification-inbox";
import { useLateClarificationMessage } from "@/hooks/use-late-clarification-message";
import { NeedsYouInboxRow } from "./needs-you-inbox-row";

export function NeedsYouInboxRowWithLateAnswer({
  bundle,
  allocationRef,
}: {
  bundle: ClarificationInboxBundle;
  allocationRef: RefObject<HTMLElement | null>;
}) {
  const lateAnswer = useLateClarificationMessage(bundle.messages[0]);
  return (
    <NeedsYouInboxRow
      bundle={bundle}
      allocationRef={allocationRef}
      onLateAnswer={lateAnswer.send}
      lateAnswerState={lateAnswer.state}
    />
  );
}
