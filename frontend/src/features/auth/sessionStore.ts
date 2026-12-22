import { parseUser } from '../../api/authApi';
import type { LoginResult, Session } from '../../types/auth';
import { isRecord } from '../../utils/isRecord';

/** localStorage key of the persisted session (shared by all tabs of the same origin). */
export const SESSION_STORAGE_KEY = 'jobboard.session';

export function createSession(result: LoginResult, now: number = Date.now()): Session {
  return {
    accessToken: result.accessToken,
    expiresAt: now + result.expiresIn * 1000,
    user: result.user,
  };
}

export function isExpired(session: Session, now: number = Date.now()): boolean {
  return now >= session.expiresAt;
}

/** Parses a stored session; malformed or expired values yield `null`. */
export function parseSession(raw: string | null, now: number = Date.now()): Session | null {
  if (!raw) {
    return null;
  }
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (
    !isRecord(value) ||
    typeof value.accessToken !== 'string' ||
    !value.accessToken ||
    typeof value.expiresAt !== 'number'
  ) {
    return null;
  }
  const user = parseUser(value.user);
  if (!user) {
    return null;
  }
  const session: Session = { accessToken: value.accessToken, expiresAt: value.expiresAt, user };
  return isExpired(session, now) ? null : session;
}

/** Reads the persisted session, discarding it when it is malformed or expired. */
export function loadSession(now: number = Date.now()): Session | null {
  const raw = readStorage();
  const session = parseSession(raw, now);
  if (raw !== null && !session) {
    clearSession();
  }
  return session;
}

export function saveSession(session: Session): void {
  try {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Storage may be unavailable (privacy mode, quota): the session then lasts for this tab.
  }
}

export function clearSession(): void {
  try {
    localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Nothing was persisted if storage is unavailable.
  }
}

function readStorage(): string | null {
  try {
    return localStorage.getItem(SESSION_STORAGE_KEY);
  } catch {
    return null;
  }
}
