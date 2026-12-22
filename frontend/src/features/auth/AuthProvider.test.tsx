import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CANDIDATE, storeSession, storedSession, unauthorized } from '../../test/authFixtures';
import { callsTo, jsonResponse, mockApi } from '../../test/fetchMocks';
import { AuthProvider } from './AuthProvider';
import { SESSION_STORAGE_KEY } from './sessionStore';
import { useAuth } from './useAuth';

function Probe() {
  const { user, sessionEnd, signOut } = useAuth();
  return (
    <div>
      <p>User: {user ? `${user.email} (${user.role})` : 'guest'}</p>
      <p>Session end: {sessionEnd ?? 'none'}</p>
      <button type="button" onClick={signOut}>
        Sign out
      </button>
    </div>
  );
}

function renderProvider() {
  return render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );
}

describe('AuthProvider', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts as a guest without a stored session and sends no request', () => {
    const fetchMock = mockApi({});

    renderProvider();

    expect(screen.getByText('User: guest')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('restores a stored session and confirms it with the API', async () => {
    storeSession(CANDIDATE, { accessToken: 'stored-token' });
    const renamed = { ...CANDIDATE, email: 'ada.lovelace@example.com' };
    const fetchMock = mockApi({ 'GET /api/auth/me': () => jsonResponse(200, renamed) });

    renderProvider();

    expect(screen.getByText('User: ada@example.com (Candidate)')).toBeInTheDocument();
    expect(await screen.findByText('User: ada.lovelace@example.com (Candidate)')).toBeVisible();
    const [request] = callsTo(fetchMock, 'GET /api/auth/me');
    expect(new Headers(request?.headers).get('Authorization')).toBe('Bearer stored-token');
    expect(storedSession()).toMatchObject({ user: renamed });
  });

  it('ends a restored session that the API rejects', async () => {
    storeSession();
    mockApi({ 'GET /api/auth/me': unauthorized });

    renderProvider();

    expect(await screen.findByText('User: guest')).toBeInTheDocument();
    expect(screen.getByText('Session end: expired')).toBeInTheDocument();
    expect(storedSession()).toBeNull();
  });

  it('keeps a restored session while the API is unreachable', async () => {
    storeSession();
    const fetchMock = mockApi({
      'GET /api/auth/me': () => {
        throw new TypeError('Failed to fetch');
      },
    });

    renderProvider();

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalled();
    });
    expect(screen.getByText('User: ada@example.com (Candidate)')).toBeInTheDocument();
    expect(storedSession()).not.toBeNull();
  });

  it('ends the session when the access token expires', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    storeSession(CANDIDATE, { expiresInMs: 5_000 });
    mockApi({ 'GET /api/auth/me': () => jsonResponse(200, CANDIDATE) });
    renderProvider();
    expect(screen.getByText('User: ada@example.com (Candidate)')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(5_000);
    });

    expect(await screen.findByText('User: guest')).toBeInTheDocument();
    expect(screen.getByText('Session end: expired')).toBeInTheDocument();
    expect(storedSession()).toBeNull();
  });

  it('clears the token and user on sign-out', async () => {
    const user = userEvent.setup();
    storeSession();
    mockApi({ 'GET /api/auth/me': () => jsonResponse(200, CANDIDATE) });
    renderProvider();

    await user.click(screen.getByRole('button', { name: 'Sign out' }));

    expect(screen.getByText('User: guest')).toBeInTheDocument();
    expect(screen.getByText('Session end: signed-out')).toBeInTheDocument();
    expect(storedSession()).toBeNull();
  });

  it('follows sign-in and sign-out in other tabs', async () => {
    mockApi({});
    renderProvider();
    const otherTabSession = storeSession(CANDIDATE, { accessToken: 'other-tab' });

    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: SESSION_STORAGE_KEY,
          newValue: JSON.stringify(otherTabSession),
        }),
      );
    });
    expect(await screen.findByText('User: ada@example.com (Candidate)')).toBeInTheDocument();

    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', { key: SESSION_STORAGE_KEY, newValue: null }),
      );
    });
    expect(await screen.findByText('User: guest')).toBeInTheDocument();
    expect(screen.getByText('Session end: signed-out')).toBeInTheDocument();
  });

  it('does not bring back a session that another tab signed out during confirmation', async () => {
    storeSession(CANDIDATE, { accessToken: 'tok-1' });
    let respond: (response: Response) => void = () => undefined;
    const fetchMock = mockApi({});
    fetchMock.mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          respond = resolve;
        }),
    );
    renderProvider();
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledOnce();
    });

    localStorage.removeItem(SESSION_STORAGE_KEY); // the other tab signs out…
    await act(async () => {
      respond(jsonResponse(200, CANDIDATE)); // …before this tab's /me check returns
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', { key: SESSION_STORAGE_KEY, newValue: null }),
      );
    });

    expect(storedSession()).toBeNull();
    expect(await screen.findByText('User: guest')).toBeInTheDocument();
  });

  it('requires the provider', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(() => render(<Probe />)).toThrow('useAuth must be used within <AuthProvider>');
  });
});
