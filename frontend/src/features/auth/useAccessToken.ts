import { useCallback } from 'react';

import { ApiError } from '../../api/httpClient';
import { useAuth } from './useAuth';

/**
 * The signed-in session's access token (if any) for API calls, and an error handler that
 * ends the session when the API rejects the token (HTTP 401). Route guards then send the
 * user to the sign-in page.
 */
export function useAccessToken(): {
  accessToken: string | undefined;
  handleAuthError: (error: unknown) => void;
} {
  const { session, endRejectedSession } = useAuth();
  const handleAuthError = useCallback(
    (error: unknown) => {
      if (error instanceof ApiError && error.status === 401) {
        endRejectedSession();
      }
    },
    [endRejectedSession],
  );
  return { accessToken: session?.accessToken, handleAuthError };
}
