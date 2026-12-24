import { useCallback } from 'react';

import { ApiError } from '../../api/httpClient';
import { useAuth } from './useAuth';

export interface AccessToken {
  /** The signed-in session's access token, if any. */
  accessToken: string | undefined;
  /** Ends the session when the API rejected its token (HTTP 401); route guards take over. */
  handleAuthError: (error: unknown) => void;
  /**
   * Sends a request with the access token and handles a rejected token; the request's own
   * error is passed on (e.g. to be shown by a form).
   */
  authorizedRequest: <T>(request: (accessToken: string | undefined) => Promise<T>) => Promise<T>;
}

/** The session's access token for API calls, with the shared handling of rejected tokens. */
export function useAccessToken(): AccessToken {
  const { session, endRejectedSession } = useAuth();
  const accessToken = session?.accessToken;
  const handleAuthError = useCallback(
    (error: unknown) => {
      if (error instanceof ApiError && error.status === 401) {
        endRejectedSession();
      }
    },
    [endRejectedSession],
  );
  const authorizedRequest = useCallback(
    async <T>(request: (token: string | undefined) => Promise<T>): Promise<T> => {
      try {
        return await request(accessToken);
      } catch (error) {
        handleAuthError(error);
        throw error;
      }
    },
    [accessToken, handleAuthError],
  );
  return { accessToken, handleAuthError, authorizedRequest };
}
