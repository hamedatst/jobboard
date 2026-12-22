import { useCallback, useEffect, useState } from 'react';

import { fetchCurrentUser } from '../../api/authApi';
import { ApiError, SERVER_ERROR_MESSAGE } from '../../api/httpClient';
import type { User } from '../../types/auth';
import { useAuth } from './useAuth';

export type CurrentAccountState =
  { status: 'loading' } | { status: 'success'; user: User } | { status: 'error'; message: string };

/**
 * Looks up the signed-in account with `GET /api/auth/me`. A rejected token (HTTP 401) ends
 * the session, which sends the user to the sign-in page.
 */
export function useCurrentAccount(): { state: CurrentAccountState; retry: () => void } {
  const { session, endRejectedSession } = useAuth();
  const accessToken = session?.accessToken;
  const [state, setState] = useState<CurrentAccountState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!accessToken) {
      return;
    }
    const controller = new AbortController();
    fetchCurrentUser(accessToken, controller.signal)
      .then((user) => {
        if (!controller.signal.aborted) {
          setState({ status: 'success', user });
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        if (error instanceof ApiError && error.status === 401) {
          endRejectedSession();
          return;
        }
        const message = error instanceof ApiError ? error.message : SERVER_ERROR_MESSAGE;
        setState({ status: 'error', message });
      });
    return () => {
      controller.abort();
    };
  }, [accessToken, attempt, endRejectedSession]);

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    setAttempt((count) => count + 1);
  }, []);

  return { state, retry };
}
