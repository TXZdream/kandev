import { type Page } from "@playwright/test";

export type GatewayRequest = {
  action?: string;
  payload: Record<string, unknown>;
};

/** Capture gateway requests emitted after the listener is attached. */
export function captureGatewayRequests(page: Page): GatewayRequest[] {
  const requests: GatewayRequest[] = [];
  page.on("websocket", (socket) => {
    if (!socket.url().endsWith("/ws")) return;
    socket.on("framesent", (event) => {
      if (typeof event.payload !== "string") return;
      try {
        const frame = JSON.parse(event.payload) as {
          type?: string;
          action?: string;
          payload?: Record<string, unknown>;
        };
        if (frame.type === "request") {
          requests.push({ action: frame.action, payload: frame.payload ?? {} });
        }
      } catch {
        // Ignore non-JSON gateway frames.
      }
    });
  });
  return requests;
}
