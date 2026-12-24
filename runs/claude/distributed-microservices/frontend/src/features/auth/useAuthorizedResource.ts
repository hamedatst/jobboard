import type { RequestContext } from '../../api/httpClient';
import { type Resource, useResource } from '../../hooks/useResource';
import { useAccessToken } from './useAccessToken';

/**
 * Loads data with the signed-in user's access token: like `useResource`, but the token is part
 * of the key (signing in or out loads the data again) and a rejected token ends the session.
 *
 * `key` must identify everything else the loader depends on (e.g. the job id and page).
 */
export function useAuthorizedResource<T>(
  key: string,
  load: (context: RequestContext & { signal: AbortSignal }) => Promise<T>,
): Resource<T> {
  const { accessToken, handleAuthError } = useAccessToken();
  return useResource(`${key}|${accessToken ?? ''}`, (signal) => load({ accessToken, signal }), {
    onError: handleAuthError,
  });
}
