import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';

import {
  fetchCurrentUser,
  registerAccount,
  requestAccessToken,
  type Credentials,
} from '../api/auth';
import { ApiError } from '../api/client';
import { AuthContext, type AuthContextValue, type AuthState } from './AuthContext';
import {
  SESSION_STORAGE_KEY,
  clearStoredSession,
  readStoredSession,
  storeSession,
} from './sessionStore';

function initialState(): AuthState {
  return readStoredSession() ? { status: 'restoring' } : { status: 'anonymous' };
}

interface AuthProviderProps {
  children: ReactNode;
}

/**
 * Owns the authenticated session: restores it from storage at startup, logs
 * in and out, ends it when the access token expires or is rejected by the API
 * and follows logouts made in other browser tabs.
 */
export function AuthProvider({ children }: AuthProviderProps) {
  const [state, setState] = useState<AuthState>(initialState);

  const endSession = useCallback((sessionEnded: boolean) => {
    clearStoredSession();
    setState({ status: 'anonymous', sessionEnded });
  }, []);

  // Validate a stored token once at startup.
  useEffect(() => {
    const stored = readStoredSession();
    if (!stored) {
      return;
    }
    const controller = new AbortController();
    fetchCurrentUser(stored.accessToken, controller.signal).then(
      (user) => {
        setState({ status: 'authenticated', user, ...stored });
      },
      (error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        if (error instanceof ApiError && error.status === 401) {
          endSession(true);
        } else {
          // Server unreachable: keep the token so a later reload can restore it.
          setState({ status: 'anonymous' });
        }
      },
    );
    return () => {
      controller.abort();
    };
  }, [endSession]);

  // End the session in the interface as soon as the access token expires.
  const expiresAt = state.status === 'authenticated' ? state.expiresAt : null;
  useEffect(() => {
    if (expiresAt === null) {
      return;
    }
    const timer = window.setTimeout(
      () => {
        endSession(true);
      },
      Math.max(0, expiresAt - Date.now()),
    );
    return () => {
      window.clearTimeout(timer);
    };
  }, [expiresAt, endSession]);

  // Follow logouts performed in other tabs.
  useEffect(() => {
    function handleStorage(event: StorageEvent) {
      const affectsSession = event.key === null || event.key === SESSION_STORAGE_KEY;
      if (affectsSession && readStoredSession() === null) {
        setState((current) =>
          current.status === 'authenticated' ? { status: 'anonymous' } : current,
        );
      }
    }
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const logIn = useCallback(async (credentials: Credentials) => {
    const token = await requestAccessToken(credentials);
    const user = await fetchCurrentUser(token.accessToken);
    const session = {
      accessToken: token.accessToken,
      expiresAt: Date.now() + token.expiresIn * 1000,
    };
    storeSession(session);
    setState({ status: 'authenticated', user, ...session });
    return user;
  }, []);

  const logOut = useCallback(() => {
    endSession(false);
  }, [endSession]);

  const currentToken = state.status === 'authenticated' ? state.accessToken : null;
  const expireSession = useCallback(
    (accessToken: string) => {
      if (accessToken === currentToken) {
        endSession(true);
      }
    },
    [currentToken, endSession],
  );

  const value = useMemo<AuthContextValue>(
    () => ({ state, logIn, register: registerAccount, logOut, expireSession }),
    [state, logIn, logOut, expireSession],
  );

  return <AuthContext value={value}>{children}</AuthContext>;
}
