import type { StoreApi } from "zustand";
import type { AppState } from "./store";
import { storeReadScopeIdentity } from "./shared-resource-reads";

type RouteFocus = {
  taskId: string;
  sessionId: string;
  navigationRevision: number;
  scope: string;
};
const requests = new WeakMap<StoreApi<AppState>, RouteFocus>();

export function requestTaskRouteFocus(
  store: StoreApi<AppState>,
  taskId: string,
  sessionId: string,
) {
  requests.set(store, {
    taskId,
    sessionId,
    navigationRevision: store.getState().taskRemoval.navigationRevision,
    scope: storeReadScopeIdentity(store),
  });
}
