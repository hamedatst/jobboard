import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { LOGGED_OUT_NOTICE } from '../../auth/messages';
import { readStoredSession } from '../../auth/sessionStore';
import { expectNoAccessibilityViolations } from '../../test/axe';
import { installFakeBackend, storeSessionFor } from '../../test/fakeBackend';
import { renderRoute } from '../../test/renderRoute';

function accountNav() {
  return screen.getByRole('navigation', { name: 'Account' });
}

/** The account navigation once a stored session has been restored. */
async function restoredAccountNav() {
  const logOut = await screen.findByRole('button', { name: 'Log out' });
  return { nav: accountNav(), logOut };
}

function renderLoggedIn(path = '/') {
  const backend = installFakeBackend();
  const account = backend.addAccount({ email: 'grace@example.com', role: 'Employer' });
  storeSessionFor(backend, account);
  return { backend, ...renderRoute(path) };
}

describe('AccountNav', () => {
  it('offers guests to log in or create an account', () => {
    renderRoute('/');

    const nav = accountNav();
    expect(within(nav).getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login');
    expect(within(nav).getByRole('link', { name: 'Create account' })).toHaveAttribute(
      'href',
      '/register',
    );
  });

  it('returns guests to the page they came from after logging in', async () => {
    const { router, user } = renderRoute('/some/page?q=1');

    await user.click(within(accountNav()).getByRole('link', { name: 'Log in' }));

    expect(router.state.location.pathname).toBe('/login');
    expect(router.state.location.state).toEqual({ from: '/some/page?q=1' });

    // Switching to registration keeps the original target.
    await user.click(within(accountNav()).getByRole('link', { name: 'Create account' }));
    expect(router.state.location.pathname).toBe('/register');
    expect(router.state.location.state).toEqual({ from: '/some/page?q=1' });
  });

  it('shows no guest links while a stored session is being checked', async () => {
    renderLoggedIn();

    expect(screen.queryByRole('navigation', { name: 'Account' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Log in' })).not.toBeInTheDocument();
    expect((await restoredAccountNav()).logOut).toBeVisible();
  });

  it('shows the signed-in email address and role', async () => {
    renderLoggedIn();

    const { nav } = await restoredAccountNav();
    expect(nav).toHaveTextContent('Signed in as grace@example.com, Employer');
    expect(within(nav).queryByRole('link', { name: 'Log in' })).not.toBeInTheDocument();

    await expectNoAccessibilityViolations();
  });

  it('logs out on the client, confirms it and moves focus to the confirmation', async () => {
    const { backend, router, user } = renderLoggedIn('/');
    const { logOut } = await restoredAccountNav();
    const requestCount = backend.accountRequests().length;

    await user.click(logOut);

    const notice = await screen.findByRole('status');
    expect(notice).toHaveTextContent(LOGGED_OUT_NOTICE);
    await waitFor(() => {
      expect(notice).toHaveFocus();
    });
    expect(router.state.location.pathname).toBe('/');
    expect(readStoredSession()).toBeNull();
    expect(within(accountNav()).getByRole('link', { name: 'Log in' })).toBeInTheDocument();
    expect(screen.queryByText('grace@example.com')).not.toBeInTheDocument();
    // Logout is client-side only: no request is sent.
    expect(backend.accountRequests()).toHaveLength(requestCount);
  });

  it('lets the user dismiss the confirmation and returns focus to the main content', async () => {
    const { user } = renderLoggedIn('/');
    await user.click((await restoredAccountNav()).logOut);
    await screen.findByText(LOGGED_OUT_NOTICE);

    await user.click(screen.getByRole('button', { name: 'Dismiss message' }));

    expect(screen.queryByText(LOGGED_OUT_NOTICE)).not.toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveFocus();
  });
});
