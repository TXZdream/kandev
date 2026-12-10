import type { Draft } from "immer";
import type { UISlice } from "./types";

type ImmerSet = (recipe: (draft: Draft<UISlice>) => void) => void;

export function buildQuickChatSetupSeedActions(set: ImmerSet) {
  return {
    seedQuickChatSetup: (workspaceId: string, message: string) => {
      set((draft) => {
        draft.quickChatSetupSeed = {
          workspaceId,
          message,
          nonce: (draft.quickChatSetupSeed?.nonce ?? 0) + 1,
        };
      });
    },
    consumeQuickChatSetupSeed: (nonce: number) => {
      set((draft) => {
        if (draft.quickChatSetupSeed?.nonce === nonce) draft.quickChatSetupSeed = null;
      });
    },
  };
}
