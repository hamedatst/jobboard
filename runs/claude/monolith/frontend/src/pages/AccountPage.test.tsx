import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { SESSION_STORAGE_KEY } from '../features/auth/sessionStorage';
import { expectNoAccessibilityViolations } from '../test/accessibility';
import {
  CANDIDATE,
  EMPLOYER,
  STORED_TOKEN,
  errorResponse,
  storeSession,
  userResponse,
} from '../test/auth';
import { mockFetch, recordedRequest } from '../test/http';
import { renderRoute } from '../test/renderRoute';

async function openAccountPage() {
  const view = renderRoute('/account');
  await screen.findByRole('heading', { level: 1, name: 'My account' });
  return view;
}

describe('account page', () => {
  it('shows the account loaded with the stored access token', async () => {
    storeSession();
    const fetchMock = mockFetch(userResponse(EMPLOYER));

    await openAccountPage();

    expect(recordedRequest(fetchMock, 0).headers.get('Authorization')).toBe(
      `Bearer ${STORED_TOKEN}`,
    );
    const details = screen.getByRole('region', { name: 'Account details' });
    expect(within(details).getByText(EMPLOYER.email)).toBeInTheDocument();
    expect(within(details).getByText('Employer')).toBeInTheDocument();
    expect(within(details).getByText('Login expires')).toBeInTheDocument();
    expect(document.title).toBe('My account · JobBoard');
    await expectNoAccessibilityViolations();
  });

  it('shows a loading state while the stored login is checked', () => {
    storeSession();
    mockFetch('pending');

    renderRoute('/account');

    expect(screen.getByRole('status')).toHaveTextContent('Checking your login…');
  });

  it('requires a login when there is no stored session', async () => {
    renderRoute('/account');

    expect(await screen.findByRole('heading', { level: 1, name: 'Log in' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Log in to continue');
  });

  it('discards a stored token that the API rejects', async () => {
    storeSession();
    mockFetch(errorResponse(401));

    renderRoute('/account');

    expect(await screen.findByRole('heading', { level: 1, name: 'Log in' })).toBeInTheDocument();
    expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });

  it('keeps the login and offers a retry when the API cannot be reached', async () => {
    storeSession();
    mockFetch(new TypeError('Failed to fetch'), userResponse(CANDIDATE));
    renderRoute('/account');
    const user = userEvent.setup();

    expect(
      await screen.findByRole('heading', { level: 1, name: 'We could not confirm your login' }),
    ).toBeInTheDocument();
    expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).not.toBeNull();
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'My account' }),
    ).toBeInTheDocument();
  });

  describe('logout', () => {
    it('clears the token and user, confirms the logout, and protects pages again', async () => {
      storeSession();
      mockFetch(userResponse(CANDIDATE));
      const { router } = await openAccountPage();
      const user = userEvent.setup();

      await user.click(within(screen.getByRole('main')).getByRole('button', { name: 'Log out' }));

      expect(await screen.findByRole('heading', { level: 1, name: 'Log in' })).toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveTextContent('You have logged out');
      expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
      expect(screen.queryByRole('link', { name: 'My account' })).not.toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Log in' })).toBeInTheDocument();

      await act(() => router.navigate('/account'));

      expect(screen.getByRole('heading', { level: 1, name: 'Log in' })).toBeInTheDocument();
      expect(screen.queryByText(CANDIDATE.email)).not.toBeInTheDocument();
    });

    it('is available from the header on every page', async () => {
      storeSession();
      mockFetch(userResponse(CANDIDATE));
      await openAccountPage();
      const user = userEvent.setup();

      await user.click(
        within(screen.getByRole('navigation', { name: 'Account' })).getByRole('button', {
          name: 'Log out',
        }),
      );

      expect(await screen.findByRole('heading', { level: 1, name: 'Log in' })).toBeInTheDocument();
      expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
    });

    it('follows a logout in another browser tab', async () => {
      storeSession();
      mockFetch(userResponse(CANDIDATE));
      await openAccountPage();

      act(() => {
        window.localStorage.removeItem(SESSION_STORAGE_KEY);
        window.dispatchEvent(new StorageEvent('storage', { key: SESSION_STORAGE_KEY }));
      });

      expect(await screen.findByRole('heading', { level: 1, name: 'Log in' })).toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveTextContent('You have logged out');
    });
  });

  it('ends the session when the access token expires', async () => {
    storeSession({ expiresAt: Date.now() + 1000 });
    mockFetch(userResponse(CANDIDATE));
    await openAccountPage();

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Log in' }, { timeout: 4000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Your login has expired');
    expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });
});
