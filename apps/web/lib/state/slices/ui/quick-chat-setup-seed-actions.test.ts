import { describe, expect, it } from "vitest";
import { createAppStore } from "@/lib/state/store";

describe("quick chat setup seed", () => {
  it("is cleared only by the consumer of the latest seed", () => {
    const store = createAppStore();
    store.getState().seedQuickChatSetup("ws-1", "Add a health check");
    const first = store.getState().quickChatSetupSeed;
    store.getState().seedQuickChatSetup("ws-1", "Fix the login test");
    const latest = store.getState().quickChatSetupSeed;

    store.getState().consumeQuickChatSetupSeed(first!.nonce);
    expect(store.getState().quickChatSetupSeed).toEqual(latest);

    store.getState().consumeQuickChatSetupSeed(latest!.nonce);
    expect(store.getState().quickChatSetupSeed).toBeNull();
  });
});
