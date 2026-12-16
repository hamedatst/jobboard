import { useEffect } from 'react';
import { useRemoteData } from '../../hooks/useRemoteData';
import { isUnauthenticated } from '../../lib/requestErrors';
import type { ActiveSession } from './useSession';

/**
 * Loads data that needs the logged-in user's token. If the API answers 401 (the login expired
 * or was revoked), the session ends and the login page explains why; until then the result
 * reports `sessionEnded` so the page can keep showing its loading state instead of an error.
 */
export function useSessionData<T>(
  session: ActiveSession,
  key: string,
  load: (accessToken: string, signal: AbortSignal) => Promise<T>,
) {
  const { accessToken, expireSession, user } = session;
  const remote = useRemoteData(`${String(user.id)}:${key}`, (signal) => load(accessToken, signal));
  const sessionEnded = remote.state.status === 'error' && isUnauthenticated(remote.state.error);

  useEffect(() => {
    if (sessionEnded) {
      expireSession();
    }
  }, [sessionEnded, expireSession]);

  return { ...remote, sessionEnded };
}
