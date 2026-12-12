/**
 * Convert HTTP URL to WebSocket URL.
 * http://localhost:38429 → ws://localhost:38429/ws
 * https://api.example.com → wss://api.example.com/ws
 */
export function httpToWebSocketUrl(baseUrl: string): string {
  try {
    const url = new URL(baseUrl);
    const protocol = url.protocol === "https:" ? "wss:" : "ws:";
    return `${protocol}//${url.host}/ws`;
  } catch {
    throw new Error(`Invalid URL format: ${baseUrl}`);
  }
}
