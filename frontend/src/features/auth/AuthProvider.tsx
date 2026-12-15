import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { fetchCurrentUser, requestAccessToken } from '../../api/auth';
import { ApiError, isAbortError } from '../../api/client';
import type { Credentials, User } from '../../types/auth';
import {
  AuthContext,
  type AuthContextValue,
  type AuthState,
  type SessionEndReason,
} from './authContext';
import {
  SESSION_STORAGE_KEY,
  clearStoredSession,
  readStoredSession,
  writeStoredSession,
  type StoredSession,
} from './sessionStorage';

/** `setTimeout` delays are 32-bit; longer delays would fire immediately. */
const MAX_TIMER_DELAY_MS = 2_147_483_647;

function initialAuthState(): AuthState {
  const session = readStoredSession();
  return session ? { status: 'restoring', session } : { status: 'anonymous', endReason: null };
}

/** The state after another browser tab stored or removed the session. */
function stateAfterExternalChange(current: AuthState, stored: StoredSession | null): AuthState {
  if (stored === null) {
    return current.status === 'anonymous'
      ? current
      : { status: 'anonymous', endReason: 'logged-out' };
  }
  if ('session' in current && current.session.accessToken === stored.accessToken) {
    return current;
  }
  return { status: 'restoring', session: stored };
}

/**
 * Owns the authentication state of the frontend.
 *
 * - Login stores the access token (with its expiry) and loads the user from `/api/auth/me`.
 * - On start-up, a stored token is verified with `/api/auth/me` before it is trusted.
 * - Logout is client-side only (SRS): the token and the user are discarded.
 * - The session ends automatically when the token expires or another tab logs out.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>(initialAuthState);

  const endSession = useCallback((endReason: SessionEndReason) => {
    clearStoredSession();
    setState({ status: 'anonymous', endReason });
  }, []);

  const sessionToVerify = state.status === 'restoring' ? state.session : null;
  useEffect(() => {
    if (sessionToVerify === null) {
      return;
    }
    const controller = new AbortController();
    fetchCurrentUser(sessionToVerify.accessToken, controller.signal).then(
      (user) => {
        if (!controller.signal.aborted) {
          setState({ status: 'authenticated', user, session: sessionToVerify });
        }
      },
      (error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) {
          return;
        }
        if (error instanceof ApiError && error.status === 401) {
          // The API no longer accepts the token, so the stored session is useless.
          clearStoredSession();
          setState({ status: 'anonymous', endReason: null });
        } else {
          setState({ status: 'unverified', session: sessionToVerify });
        }
      },
    );
    return () => {
      controller.abort();
    };
  }, [sessionToVerify]);

  const expiresAt = state.status === 'authenticated' ? state.session.expiresAt : null;
  useEffect(() => {
    if (expiresAt === null) {
      return;
    }
    const delay = Math.min(Math.max(expiresAt - Date.now(), 0), MAX_TIMER_DELAY_MS);
    const timer = window.setTimeout(() => {
      endSession('expired');
    }, delay);
    return () => {
      window.clearTimeout(timer);
    };
  }, [expiresAt, endSession]);

  useEffect(() => {
    function handleStorageChange(event: StorageEvent) {
      // `key` is null when another tab cleared the whole storage area.
      if (event.key !== null && event.key !== SESSION_STORAGE_KEY) {
        return;
      }
      const stored = readStoredSession();
      setState((current) => stateAfterExternalChange(current, stored));
    }
    window.addEventListener('storage', handleStorageChange);
    return () => {
      window.removeEventListener('storage', handleStorageChange);
    };
  }, []);

  const logIn = useCallback(async (credentials: Credentials): Promise<User> => {
    const requestedAt = Date.now();
    const token = await requestAccessToken(credentials);
    const user = await fetchCurrentUser(token.accessToken);
    const session: StoredSession = {
      accessToken: token.accessToken,
      expiresAt: requestedAt + token.expiresInSeconds * 1000,
    };
    writeStoredSession(session);
    setState({ status: 'authenticated', user, session });
    return user;
  }, []);

  const logOut = useCallback(() => {
    endSession('logged-out');
  }, [endSession]);

  const expireSession = useCallback(() => {
    endSession('expired');
  }, [endSession]);

  const retrySessionCheck = useCallback(() => {
    const stored = readStoredSession();
    setState((current) => {
      if (current.status !== 'unverified') {
        return current;
      }
      return stored
        ? { status: 'restoring', session: stored }
        : { status: 'anonymous', endReason: 'expired' };
    });
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ state, logIn, logOut, expireSession, retrySessionCheck }),
    [state, logIn, logOut, expireSession, retrySessionCheck],
  );

  return <AuthContext value={value}>{children}</AuthContext>;
}
