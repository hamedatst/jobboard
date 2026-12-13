/**
 * Persistence of the access token in `localStorage`, so a login survives page reloads and is
 * shared by all tabs. Only the token and its expiry time are stored; the user is always
 * loaded from `GET /api/auth/me`, so the displayed account and role are never stale.
 */

export const SESSION_STORAGE_KEY = 'jobboard.session';

export interface StoredSession {
  accessToken: string;
  /** Expiry time in milliseconds since the epoch, computed from the token lifetime. */
  expiresAt: number;
}

function isStoredSession(value: unknown): value is StoredSession {
  return (
    typeof value === 'object' &&
    value !== null &&
    'accessToken' in value &&
    'expiresAt' in value &&
    typeof value.accessToken === 'string' &&
    value.accessToken.length > 0 &&
    typeof value.expiresAt === 'number' &&
    Number.isFinite(value.expiresAt)
  );
}

/** Removes the stored session. Storage failures (e.g. disabled storage) are ignored. */
export function clearStoredSession(): void {
  try {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Nothing is stored if storage is unavailable.
  }
}

/** Returns the stored session if it is well-formed and unexpired; otherwise discards it. */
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
  return { accessToken: parsed.accessToken, expiresAt: parsed.expiresAt };
}

/**
 * Stores the session. If storage is unavailable the login still works, but only until the
 * page is reloaded.
 */
export function writeStoredSession(session: StoredSession): void {
  try {
    window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Keep the session in memory only.
  }
}
