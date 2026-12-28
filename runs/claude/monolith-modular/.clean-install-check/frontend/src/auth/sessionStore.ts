/**
 * Persists the access token in localStorage so that a session survives page
 * reloads. Logging out removes it. Storage failures (e.g. disabled storage)
 * degrade to a session that lasts until the page is closed.
 */

export const SESSION_STORAGE_KEY = 'jobboard.session';

export interface StoredSession {
  accessToken: string;
  /** Expiry time in milliseconds since the epoch. */
  expiresAt: number;
}

function isStoredSession(value: unknown): value is StoredSession {
  return (
    typeof value === 'object' &&
    value !== null &&
    'accessToken' in value &&
    typeof value.accessToken === 'string' &&
    value.accessToken.length > 0 &&
    'expiresAt' in value &&
    typeof value.expiresAt === 'number'
  );
}

/** The stored session, or `null` if there is none or it has expired. */
export function readStoredSession(now: number = Date.now()): StoredSession | null {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
  } catch {
    return null;
  }
  if (raw === null) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = null;
  }
  if (!isStoredSession(parsed) || parsed.expiresAt <= now) {
    clearStoredSession();
    return null;
  }
  return parsed;
}

export function storeSession(session: StoredSession): void {
  try {
    window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Storage unavailable: the session remains in memory only.
  }
}

export function clearStoredSession(): void {
  try {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Nothing stored.
  }
}
