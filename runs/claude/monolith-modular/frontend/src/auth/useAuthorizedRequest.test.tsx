import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ApiError } from '../api/client';
import { installFakeBackend, storeSessionFor } from '../test/fakeBackend';
import { AuthProvider } from './AuthProvider';
import { LOGIN_REQUIRED_MESSAGE } from './messages';
import { readStoredSession } from './sessionStore';
import { useAuth } from './useAuth';
import { useAuthorizedRequest } from './useAuthorizedRequest';

function renderSignedIn() {
  const backend = installFakeBackend();
  const account = backend.addAccount({ email: 'hiring@example.com', role: 'Employer' });
  const accessToken = storeSessionFor(backend, account);
  const rendered = renderHook(() => ({ auth: useAuth(), request: useAuthorizedRequest() }), {
    wrapper: AuthProvider,
  });
  return { backend, accessToken, ...rendered };
}

async function signedIn(result: ReturnType<typeof renderSignedIn>['result']) {
  await waitFor(() => {
    expect(result.current.auth.state.status).toBe('authenticated');
  });
}

describe('useAuthorizedRequest', () => {
  it('passes the access token of the session to the request', async () => {
    const { accessToken, result } = renderSignedIn();
    await signedIn(result);

    const value = await result.current.request.authorized((token) => Promise.resolve(token));

    expect(value).toBe(accessToken);
    expect(result.current.request.user?.email).toBe('hiring@example.com');
  });

  it('ends the session when the API rejects the token', async () => {
    const { result } = renderSignedIn();
    await signedIn(result);

    await act(async () => {
      await expect(
        result.current.request.authorized(() => Promise.reject(new ApiError(401, 'Expired'))),
      ).rejects.toMatchObject({ status: 401 });
    });

    expect(result.current.auth.state).toEqual({ status: 'anonymous', sessionEnded: true });
    expect(readStoredSession()).toBeNull();
  });

  it('keeps the session for other errors', async () => {
    const { result } = renderSignedIn();
    await signedIn(result);

    await act(async () => {
      await expect(
        result.current.request.authorized(() => Promise.reject(new ApiError(403, 'Forbidden'))),
      ).rejects.toMatchObject({ status: 403 });
    });

    expect(result.current.auth.state.status).toBe('authenticated');
  });

  it('ignores the rejection of a token that is no longer current', async () => {
    const { result } = renderSignedIn();
    await signedIn(result);

    act(() => {
      result.current.auth.expireSession('an-earlier-token');
    });

    expect(result.current.auth.state.status).toBe('authenticated');
  });

  it('refuses to send requests without a session', async () => {
    installFakeBackend();
    const { result } = renderHook(() => useAuthorizedRequest(), { wrapper: AuthProvider });

    await expect(result.current.authorized(() => Promise.resolve('sent'))).rejects.toEqual(
      new ApiError(401, LOGIN_REQUIRED_MESSAGE),
    );
    expect(result.current.user).toBeNull();
  });
});
