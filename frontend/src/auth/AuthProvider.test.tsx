import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '../api/client';
import {
  DEFAULT_PASSWORD,
  INVALID_CREDENTIALS_DETAIL,
  TOKEN_LIFETIME_SECONDS,
  installFakeBackend,
  storeSessionFor,
} from '../test/fakeBackend';
import { AuthProvider } from './AuthProvider';
import { SESSION_STORAGE_KEY, readStoredSession } from './sessionStore';
import { useAuth } from './useAuth';

const CREDENTIALS = { email: 'ada@example.com', password: DEFAULT_PASSWORD };

function renderAuth() {
  return renderHook(() => useAuth(), { wrapper: AuthProvider });
}

function setUpAccount() {
  const backend = installFakeBackend();
  const account = backend.addAccount({ email: CREDENTIALS.email, role: 'Candidate' });
  return { backend, account };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('AuthProvider', () => {
  it('starts logged out without a stored session and sends no request', () => {
    const { backend } = setUpAccount();

    const { result } = renderAuth();

    expect(result.current.state).toEqual({ status: 'anonymous' });
    expect(backend.requests).toHaveLength(0);
  });

  it('restores a stored session by looking up the current user', async () => {
    const { backend, account } = setUpAccount();
    const accessToken = storeSessionFor(backend, account);

    const { result } = renderAuth();

    expect(result.current.state.status).toBe('restoring');
    await waitFor(() => {
      expect(result.current.state.status).toBe('authenticated');
    });
    expect(result.current.state).toMatchObject({
      accessToken,
      user: { email: 'ada@example.com', role: 'Candidate' },
    });
    expect(backend.requestsTo('GET /api/auth/me')[0]?.authorization).toBe(`Bearer ${accessToken}`);
  });

  it('ends the session when the stored token is rejected', async () => {
    const { backend, account } = setUpAccount();
    storeSessionFor(backend, account);
    backend.invalidateTokens();

    const { result } = renderAuth();

    await waitFor(() => {
      expect(result.current.state).toEqual({ status: 'anonymous', sessionEnded: true });
    });
    expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });

  it('keeps the stored token when the server cannot be reached', async () => {
    const { backend, account } = setUpAccount();
    storeSessionFor(backend, account);
    backend.respondWith('GET /api/auth/me', () => {
      throw new TypeError('Failed to fetch');
    });

    const { result } = renderAuth();

    await waitFor(() => {
      expect(result.current.state).toEqual({ status: 'anonymous' });
    });
    expect(readStoredSession()).not.toBeNull();
  });

  it('logs in, stores the access token and exposes the user', async () => {
    setUpAccount();
    const { result } = renderAuth();

    const user = await act(() => result.current.logIn(CREDENTIALS));

    expect(user.email).toBe('ada@example.com');
    expect(result.current.state).toMatchObject({ status: 'authenticated', user });
    const stored = readStoredSession();
    expect(stored?.accessToken).toBe(
      result.current.state.status === 'authenticated' ? result.current.state.accessToken : null,
    );
  });

  it('stays logged out when the credentials are rejected', async () => {
    setUpAccount();
    const { result } = renderAuth();

    await expect(
      act(() => result.current.logIn({ ...CREDENTIALS, password: 'wrong-password' })),
    ).rejects.toEqual(new ApiError(401, INVALID_CREDENTIALS_DETAIL));

    expect(result.current.state).toEqual({ status: 'anonymous' });
    expect(readStoredSession()).toBeNull();
  });

  it('registers an account without logging in', async () => {
    const backend = installFakeBackend();
    const { result } = renderAuth();

    const user = await act(() => result.current.register({ ...CREDENTIALS, role: 'Employer' }));

    expect(user.role).toBe('Employer');
    expect(result.current.state).toEqual({ status: 'anonymous' });
    expect(backend.requestsTo('POST /api/auth/login')).toHaveLength(0);
  });

  it('logs out on the client only: clears the token and the user state', async () => {
    const { backend } = setUpAccount();
    const { result } = renderAuth();
    await act(() => result.current.logIn(CREDENTIALS));
    const requestCount = backend.requests.length;

    act(() => {
      result.current.logOut();
    });

    expect(result.current.state).toEqual({ status: 'anonymous', sessionEnded: false });
    expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
    expect(backend.requests).toHaveLength(requestCount);
  });

  it('ends the session when the access token expires', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    setUpAccount();
    const { result } = renderAuth();
    await act(() => result.current.logIn(CREDENTIALS));

    act(() => {
      vi.advanceTimersByTime(TOKEN_LIFETIME_SECONDS * 1000 - 1);
    });
    expect(result.current.state.status).toBe('authenticated');

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current.state).toEqual({ status: 'anonymous', sessionEnded: true });
    expect(readStoredSession()).toBeNull();
  });

  it.each([
    ['removes the session', SESSION_STORAGE_KEY],
    ['clears the storage', null],
  ])('follows a logout in another tab that %s', async (_case, key) => {
    setUpAccount();
    const { result } = renderAuth();
    await act(() => result.current.logIn(CREDENTIALS));

    act(() => {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
      window.dispatchEvent(new StorageEvent('storage', { key }));
    });

    expect(result.current.state).toEqual({ status: 'anonymous' });
  });

  it('ignores storage changes in other tabs that keep the session', async () => {
    setUpAccount();
    const { result } = renderAuth();
    await act(() => result.current.logIn(CREDENTIALS));

    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'unrelated' }));
      window.dispatchEvent(new StorageEvent('storage', { key: SESSION_STORAGE_KEY }));
    });

    expect(result.current.state.status).toBe('authenticated');
  });
});

describe('useAuth', () => {
  it('fails clearly when used outside the provider', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(() => renderHook(() => useAuth())).toThrow(
      'useAuth must be used within an AuthProvider.',
    );
  });
});
