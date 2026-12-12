const SESSION_TAB_USER_ACTIVATION_TTL_MS = 1500;

type SessionTabActivationIntent = {
  expiresAt: number;
};

const sessionTabActivationIntents = new Map<string, SessionTabActivationIntent>();

export function markSessionTabUserActivationIntent(sessionId: string | null | undefined): void {
  if (!sessionId) return;
  sessionTabActivationIntents.set(sessionId, {
    expiresAt: Date.now() + SESSION_TAB_USER_ACTIVATION_TTL_MS,
  });
}

export function clearSessionTabUserActivationIntentsForTest(): void {
  sessionTabActivationIntents.clear();
}
