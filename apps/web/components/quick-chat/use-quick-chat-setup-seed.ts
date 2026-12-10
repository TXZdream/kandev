"use client";

import { useEffect, useState } from "react";
import { useAppStore } from "@/components/state-provider";
import type { QuickChatSetupDraft } from "./use-quick-chat-setup-draft";

/**
 * Applies text another surface seeded for this workspace's next conversation.
 * The returned revision changes each time a seed lands, so a mounted setup
 * form can remount with the new text.
 */
export function useQuickChatSetupSeedRevision(
  workspaceId: string,
  update: (patch: Partial<QuickChatSetupDraft>) => boolean,
): number {
  const seed = useAppStore((state) => state.quickChatSetupSeed);
  const consume = useAppStore((state) => state.consumeQuickChatSetupSeed);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!seed || seed.workspaceId !== workspaceId) return;
    if (update({ message: seed.message })) setRevision((current) => current + 1);
    consume(seed.nonce);
  }, [consume, seed, update, workspaceId]);
  return revision;
}
