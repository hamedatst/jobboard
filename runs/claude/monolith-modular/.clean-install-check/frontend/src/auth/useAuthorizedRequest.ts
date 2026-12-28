import { useCallback } from 'react';

import { ApiError, hasStatus } from '../api/client';
import type { User } from '../types/user';
import { LOGIN_REQUIRED_MESSAGE } from './messages';
import { useAuth } from './useAuth';

/**
 * Sends API requests on behalf of the signed-in account. `authorized(request)`
 * calls `request` with the access token; when the API rejects the token
 * (HTTP 401) the session ends, so that protected pages lead to the login page.
 */
export function useAuthorizedRequest() {
  const { state, expireSession } = useAuth();
  const accessToken = state.status === 'authenticated' ? state.accessToken : null;
  const user: User | null = state.status === 'authenticated' ? state.user : null;

  const authorized = useCallback(
    async <T>(request: (accessToken: string) => Promise<T>): Promise<T> => {
      if (accessToken === null) {
        throw new ApiError(401, LOGIN_REQUIRED_MESSAGE);
      }
      try {
        return await request(accessToken);
      } catch (error) {
        if (hasStatus(error, 401)) {
          expireSession(accessToken);
        }
        throw error;
      }
    },
    [accessToken, expireSession],
  );

  return { user, authorized };
}
