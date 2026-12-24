import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import {
  CANDIDATE,
  EMPLOYER,
  PASSWORD,
  healthy,
  loginResponse,
  storeSession,
  storedSession,
  unauthorized,
} from '../test/authFixtures';
import { callsTo, jsonResponse, mockApi } from '../test/fetchMocks';
import { renderRoute } from '../test/renderRoute';

describe('account page (protected)', () => {
  it('sends guests to sign in and brings them back afterwards', async () => {
    mockApi({
      'POST /api/auth/login': () => loginResponse(EMPLOYER),
      'GET /api/auth/me': () => jsonResponse(200, EMPLOYER),
    });
    const user = userEvent.setup();
    const { router } = renderRoute('/account');

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');

    await user.type(screen.getByLabelText('Email address'), EMPLOYER.email);
    await user.type(screen.getByLabelText('Password'), PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('heading', { name: 'Your account' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/account');
  });

  it('shows the current user returned by the API', async () => {
    storeSession(CANDIDATE, { accessToken: 'stored-token' });
    const fetchMock = mockApi({ 'GET /api/auth/me': () => jsonResponse(200, CANDIDATE) });
    renderRoute('/account');

    expect(await screen.findByText('ada@example.com', { selector: 'dd' })).toBeInTheDocument();
    expect(screen.getByText('Candidate', { selector: 'dd span' })).toBeInTheDocument();
    expect(screen.getByText('Signed in until')).toBeInTheDocument();
    for (const request of callsTo(fetchMock, 'GET /api/auth/me')) {
      expect(new Headers(request.headers).get('Authorization')).toBe('Bearer stored-token');
    }
    await waitFor(() => {
      expect(document.title).toBe('Your account · JobBoard');
    });
  });

  it('offers a retry when the account cannot be loaded', async () => {
    storeSession();
    let available = false;
    mockApi({
      'GET /api/auth/me': () =>
        available ? jsonResponse(200, CANDIDATE) : jsonResponse(503, { detail: 'down' }),
    });
    const user = userEvent.setup();
    renderRoute('/account');

    expect(await screen.findByRole('alert')).toHaveTextContent('We couldn’t load your account');
    available = true;
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('ada@example.com', { selector: 'dd' })).toBeInTheDocument();
  });

  it('signs out when the API rejects the token', async () => {
    storeSession();
    mockApi({ 'GET /api/auth/me': unauthorized });
    const { router } = renderRoute('/account');

    expect(await screen.findByText('Your session has ended')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
    expect(storedSession()).toBeNull();
  });
});

describe('logout', () => {
  it('clears the session, confirms it and protects pages again', async () => {
    storeSession(CANDIDATE);
    mockApi({ 'GET /api/auth/me': () => jsonResponse(200, CANDIDATE), 'GET /api/health': healthy });
    const user = userEvent.setup();
    const { router } = renderRoute('/account');
    await screen.findByText('ada@example.com', { selector: 'dd' });

    const nav = screen.getByRole('navigation', { name: 'Account' });
    await user.click(within(nav).getByRole('button', { name: 'Sign out' }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login');
    });
    expect(screen.getByText('You’ve signed out')).toBeInTheDocument();
    expect(storedSession()).toBeNull();
    expect(within(nav).getByRole('link', { name: 'Sign in' })).toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'Create account' })).toBeInTheDocument();

    await act(() => router.navigate('/account'));

    expect(router.state.location.pathname).toBe('/login');
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
  });

  it('replaces the protected page in the history instead of stacking sign-in pages', async () => {
    storeSession(CANDIDATE);
    mockApi({ 'GET /api/auth/me': () => jsonResponse(200, CANDIDATE), 'GET /api/health': healthy });
    const user = userEvent.setup();
    const { router } = renderRoute('/account', ['/']);
    await screen.findByText('ada@example.com', { selector: 'dd' });

    await user.click(
      within(screen.getByRole('navigation', { name: 'Account' })).getByRole('button', {
        name: 'Sign out',
      }),
    );
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login');
    });
    await act(() => router.navigate(-1));

    expect(router.state.location.pathname).toBe('/');
  });

  it('can also be done from the account page', async () => {
    storeSession(EMPLOYER);
    mockApi({ 'GET /api/auth/me': () => jsonResponse(200, EMPLOYER) });
    const user = userEvent.setup();
    const { router } = renderRoute('/account');
    const main = screen.getByRole('main');

    await user.click(within(main).getByRole('button', { name: 'Sign out' }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login');
    });
    expect(storedSession()).toBeNull();
  });
});
