import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';

import { fetchCurrentUser, logIn, registerAccount } from '../../api/authApi';
import { ApiError } from '../../api/httpClient';
import type { Credentials, Registration, Session } from '../../types/auth';
import {
  AccountCreatedError,
  AuthContext,
  type AuthContextValue,
  type SessionEnd,
} from './authContext';
import {
  SESSION_STORAGE_KEY,
  clearSession,
  createSession,
  loadSession,
  parseSession,
  saveSession,
} from './sessionStore';

/** Longest delay `setTimeout` supports (about 24.8 days). */
const MAX_TIMER_DELAY_MS = 2_147_483_647;

interface AuthState {
  session: Session | null;
  /** Whether the session was confirmed by the API in this tab (restored sessions are not). */
  confirmed: boolean;
  sessionEnd: SessionEnd | null;
}

function endedState(sessionEnd: SessionEnd | null): AuthState {
  return { session: null, confirmed: true, sessionEnd };
}

/**
 * Owns the authentication state: the access token and the signed-in user.
 *
 * - The session is kept in localStorage so it survives reloads and is shared by tabs.
 * - A restored session is re-checked once with `GET /api/auth/me`.
 * - The session ends automatically when the access token expires.
 * - Signing out clears the token and user state in every tab (no server call is needed).
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>(() => {
    const session = loadSession();
    return { session, confirmed: session === null, sessionEnd: null };
  });
  const { session, confirmed, sessionEnd } = state;

  const signOut = useCallback(() => {
    clearSession();
    setState(endedState('signed-out'));
  }, []);

  const endRejectedSession = useCallback(() => {
    clearSession();
    setState(endedState('expired'));
  }, []);

  const acknowledgeSessionEnd = useCallback(() => {
    setState((current) => ({ ...current, sessionEnd: null }));
  }, []);

  const signIn = useCallback(async (credentials: Credentials) => {
    const next = createSession(await logIn(credentials));
    saveSession(next);
    setState({ session: next, confirmed: true, sessionEnd: null });
    return next.user;
  }, []);

  const register = useCallback(
    async (registration: Registration) => {
      await registerAccount(registration);
      try {
        return await signIn(registration);
      } catch (error) {
        throw new AccountCreatedError({ cause: error });
      }
    },
    [signIn],
  );

  // End the session when its access token expires.
  const expiresAt = session?.expiresAt;
  useEffect(() => {
    if (expiresAt === undefined) {
      return;
    }
    const delay = Math.min(Math.max(expiresAt - Date.now(), 0), MAX_TIMER_DELAY_MS);
    const timer = setTimeout(endRejectedSession, delay);
    return () => {
      clearTimeout(timer);
    };
  }, [expiresAt, endRejectedSession]);

  // Re-check a restored session once: the account may be gone or the signing key rotated.
  const unconfirmedToken = confirmed ? undefined : session?.accessToken;
  useEffect(() => {
    if (!unconfirmedToken) {
      return;
    }
    const controller = new AbortController();
    fetchCurrentUser(unconfirmedToken, controller.signal)
      .then((user) => {
        // Persist only if storage still holds this token: another tab may have signed out
        // (or in) meanwhile, and its storage event updates this tab instead.
        const stored = loadSession();
        if (controller.signal.aborted || stored?.accessToken !== unconfirmedToken) {
          return;
        }
        const updated = { ...stored, user };
        saveSession(updated);
        setState((current) =>
          current.session?.accessToken === unconfirmedToken
            ? { ...current, session: updated, confirmed: true }
            : current,
        );
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        if (error instanceof ApiError && error.status === 401) {
          endRejectedSession();
        }
        // Other failures (e.g. the API is briefly unreachable) keep the session; protected
        // requests are still authorised by the API itself.
      });
    return () => {
      controller.abort();
    };
  }, [unconfirmedToken, endRejectedSession]);

  // Follow sign-in and sign-out performed in other tabs.
  useEffect(() => {
    function handleStorage(event: StorageEvent) {
      if (event.key !== SESSION_STORAGE_KEY && event.key !== null) {
        return;
      }
      const next = event.key === null ? null : parseSession(event.newValue);
      setState((current) => {
        if (current.session?.accessToken === next?.accessToken) {
          return current;
        }
        return next
          ? { session: next, confirmed: true, sessionEnd: null }
          : endedState('signed-out');
      });
    }
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      sessionEnd,
      signIn,
      register,
      signOut,
      endRejectedSession,
      acknowledgeSessionEnd,
    }),
    [session, sessionEnd, signIn, register, signOut, endRejectedSession, acknowledgeSessionEnd],
  );

  return <AuthContext value={value}>{children}</AuthContext>;
}
