import { useCallback, useEffect, useState } from 'react';
import { AccountError, currentUser, type User } from './api';

const storageKey = 'jobboard.session';
export interface Session {
  token: string;
  expiresAt: number;
}

function readSession(): Session | null {
  const raw = sessionStorage.getItem(storageKey);
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (value && typeof value === 'object' &&
        'token' in value && typeof value.token === 'string' &&
        'expiresAt' in value && typeof value.expiresAt === 'number' && value.expiresAt > Date.now()) {
      return { token: value.token, expiresAt: value.expiresAt };
    }
  } catch { /* Discard an unreadable saved session. */ }
  sessionStorage.removeItem(storageKey);
  return null;
}

export function useSession() {
  const [session, setSession] = useState(readSession);
  const [user, setUser] = useState<User | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const logout = useCallback(() => {
    sessionStorage.removeItem(storageKey);
    setSession(null);
    setUser(null);
    setFailed(false);
  }, []);

  useEffect(() => {
    if (!session) return;
    const controller = new AbortController();
    const expiry = window.setTimeout(logout, Math.max(0, session.expiresAt - Date.now()));
    currentUser(session.token, controller.signal).then(result => {
      if (!controller.signal.aborted) setUser(result);
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      if (error instanceof AccountError && error.status === 401) logout();
      else setFailed(true);
    });
    return () => {
      controller.abort();
      window.clearTimeout(expiry);
    };
  }, [session, logout, attempt]);

  function start(value: Session) {
    sessionStorage.setItem(storageKey, JSON.stringify(value));
    setUser(null);
    setFailed(false);
    setSession(value);
  }

  function retry() {
    setFailed(false);
    setAttempt(count => count + 1);
  }

  return { session, start, user, failed, retry, logout };
}
