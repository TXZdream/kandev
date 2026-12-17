"use client";

import { useCallback } from "react";
import { deliverProposalReply, replyToProposal } from "@/lib/api/domains/coordinator-api";
import { useProposalMutation, type ProposalDecisionOutcome } from "./use-proposal-decision";

export const REPLY_TEXT_MAX = 2000;

/** Length in Unicode code points, the unit the server validates. */
export function replyTextLength(text: string): number {
  return Array.from(text).length;
}

export type UseProposalReplyResult = {
  busy: boolean;
  reply: (text: string) => Promise<ProposalDecisionOutcome>;
  redeliver: () => Promise<ProposalDecisionOutcome>;
};

/**
 * Wraps `replyToProposal`/`deliverProposalReply` with an in-flight lock and the
 * same outcome kinds and store-apply rule as `useProposalDecision`. A 2xx reply
 * whose row is returned but not delivered is still a `decided` outcome; the
 * caller reads `reply_delivered_at` to tell them apart.
 */
export function useProposalReply(
  workspaceId: string,
  coordinatorId: string,
  proposalId: string,
): UseProposalReplyResult {
  const { busy, run } = useProposalMutation(coordinatorId, proposalId);

  const reply = useCallback(
    (text: string) => run(() => replyToProposal(workspaceId, coordinatorId, proposalId, text)),
    [run, workspaceId, coordinatorId, proposalId],
  );
  const redeliver = useCallback(
    () => run(() => deliverProposalReply(workspaceId, coordinatorId, proposalId)),
    [run, workspaceId, coordinatorId, proposalId],
  );

  return { busy, reply, redeliver };
}
