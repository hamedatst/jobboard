import { screen, waitFor, within } from '@testing-library/react';
import type { RouteObject } from 'react-router';
import { describe, expect, it } from 'vitest';

import { AppLayout } from '../components/layout/AppLayout';
import { LoginPage } from '../pages/auth/LoginPage';
import { HomePage } from '../pages/HomePage';
import { expectNoAccessibilityViolations } from '../test/axe';
import {
  DEFAULT_PASSWORD,
  installFakeBackend,
  storeSessionFor,
  type FakeBackend,
} from '../test/fakeBackend';
import { renderRoute } from '../test/renderRoute';
import type { Role } from '../types/user';
import {
  LOGGED_IN_NOTICE,
  LOGGED_OUT_NOTICE,
  LOGIN_REQUIRED_MESSAGE,
  SESSION_ENDED_MESSAGE,
} from './messages';
import { RequireAuth } from './RequireAuth';
import { readStoredSession } from './sessionStore';

/**
 * The real layout, home and login pages plus protected test pages: one for
 * any signed-in account and one restricted to employers (as the job
 * management pages of later milestones will be).
 */
const routes: RouteObject[] = [
  {
    element: <AppLayout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'login', element: <LoginPage /> },
      {
        path: 'private',
        element: (
          <RequireAuth>
            <h1>Private page</h1>
          </RequireAuth>
        ),
      },
      {
        path: 'employer',
        element: <RequireAuth allowedRoles={['Employer']} />,
        children: [{ index: true, element: <h1>Employer page</h1> }],
      },
    ],
  },
];

const EMAIL = 'ada@example.com';

function setUp(role: Role = 'Candidate') {
  const backend = installFakeBackend();
  const account = backend.addAccount({ email: EMAIL, role });
  return { backend, account };
}

async function logInThroughForm(user: ReturnType<typeof renderRoute>['user']) {
  await user.type(screen.getByRole('textbox', { name: 'Email address' }), EMAIL);
  await user.type(screen.getByLabelText('Password'), DEFAULT_PASSWORD);
  await user.click(screen.getByRole('button', { name: 'Log in' }));
}

function renderWithSession(backend: FakeBackend, path: string) {
  const account = backend.addAccount({ email: 'other@example.com', role: 'Employer' });
  storeSessionFor(backend, account);
  return renderRoute(path, { routes });
}

describe('RequireAuth', () => {
  it('sends guests to the login page and back to the protected page afterwards', async () => {
    setUp();
    const { router, user } = renderRoute('/private?tab=2', { routes });

    expect(router.state.location.pathname).toBe('/login');
    expect(screen.getByRole('status')).toHaveTextContent(LOGIN_REQUIRED_MESSAGE);
    expect(screen.queryByRole('heading', { name: 'Private page' })).not.toBeInTheDocument();

    await logInThroughForm(user);

    expect(await screen.findByRole('heading', { name: 'Private page' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/private');
    expect(router.state.location.search).toBe('?tab=2');
    expect(screen.getByText(LOGGED_IN_NOTICE)).toBeInTheDocument();
  });

  it('shows a loading state while a stored session is checked, then the page', async () => {
    const { backend } = setUp();

    renderWithSession(backend, '/private');

    expect(screen.getByRole('status')).toHaveTextContent('Checking your session…');
    expect(await screen.findByRole('heading', { name: 'Private page' })).toBeInTheDocument();
  });

  it('shows the protected page to an account with an allowed role', async () => {
    const { backend } = setUp();

    renderWithSession(backend, '/employer');

    expect(await screen.findByRole('heading', { name: 'Employer page' })).toBeInTheDocument();
  });

  it('denies access to accounts with another role', async () => {
    const { backend, account } = setUp('Candidate');
    storeSessionFor(backend, account);

    renderRoute('/employer', { routes });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Access denied' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'This page is only available to Employer accounts. You are logged in with a Candidate account.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Employer page' })).not.toBeInTheDocument();
    expect(document.title).toBe('Access denied · JobBoard');

    await expectNoAccessibilityViolations();
  });

  it('requires a new login after logging out from a protected page', async () => {
    const { backend, account } = setUp();
    const accessToken = storeSessionFor(backend, account);
    const { router, user } = renderRoute('/private', { routes });
    await screen.findByRole('heading', { name: 'Private page' });

    await user.click(screen.getByRole('button', { name: 'Log out' }));

    // Logout leaves the protected page for the home page and clears the session.
    expect(await screen.findByText(LOGGED_OUT_NOTICE)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
    expect(readStoredSession()).toBeNull();
    const accountNav = screen.getByRole('navigation', { name: 'Account' });
    expect(within(accountNav).getByRole('link', { name: 'Log in' })).toBeInTheDocument();

    // The protected page now requires logging in again.
    await router.navigate('/private');
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login');
    });
    expect(screen.getByText(LOGIN_REQUIRED_MESSAGE)).toBeInTheDocument();
    // The old token is no longer sent with any request.
    const meRequests = backend.requestsTo('GET /api/auth/me');
    expect(meRequests.every((request) => request.authorization === `Bearer ${accessToken}`)).toBe(
      true,
    );
    expect(meRequests).toHaveLength(1);
  });

  it('asks for a new login when the stored session is no longer valid', async () => {
    const { backend, account } = setUp();
    storeSessionFor(backend, account);
    backend.invalidateTokens();

    const { router } = renderRoute('/private', { routes });

    expect(await screen.findByText(SESSION_ENDED_MESSAGE)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
    expect(readStoredSession()).toBeNull();
  });
});
