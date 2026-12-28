import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { NETWORK_ERROR_MESSAGE, SERVER_ERROR_MESSAGE } from '../../api/client';
import {
  LOGGED_IN_NOTICE,
  LOGIN_REQUIRED_MESSAGE,
  SESSION_ENDED_MESSAGE,
} from '../../auth/messages';
import { SESSION_STORAGE_KEY } from '../../auth/sessionStore';
import { expectNoAccessibilityViolations } from '../../test/axe';
import {
  DEFAULT_PASSWORD,
  INVALID_CREDENTIALS_DETAIL,
  installFakeBackend,
  jsonResponse,
  storeSessionFor,
  type FakeBackend,
} from '../../test/fakeBackend';
import { renderRoute } from '../../test/renderRoute';

const EMAIL = 'ada@example.com';

function setUp(path = '/login', state?: unknown) {
  const backend = installFakeBackend();
  backend.addAccount({ email: EMAIL, role: 'Candidate' });
  return { backend, ...renderRoute(path, { state }) };
}

function emailField() {
  return screen.getByRole('textbox', { name: 'Email address' });
}

function passwordField() {
  return screen.getByLabelText('Password');
}

function submitButton() {
  return screen.getByRole('button', { name: /^log(ging)? in/i });
}

function loginRequests(backend: FakeBackend) {
  return backend.requestsTo('POST /api/auth/login');
}

describe('LoginPage', () => {
  it('renders a labelled login form with a link to registration', async () => {
    setUp();

    expect(screen.getByRole('heading', { level: 1, name: 'Log in' })).toBeInTheDocument();
    expect(document.title).toBe('Log in · JobBoard');
    expect(emailField()).toHaveAttribute('autocomplete', 'email');
    expect(emailField()).toBeRequired();
    expect(passwordField()).toHaveAttribute('type', 'password');
    expect(passwordField()).toHaveAttribute('autocomplete', 'current-password');
    expect(screen.getByRole('link', { name: 'Create an account' })).toHaveAttribute(
      'href',
      '/register',
    );

    await expectNoAccessibilityViolations();
  });

  it('logs in, returns to the home page and shows the signed-in account', async () => {
    const { backend, router, user } = setUp();

    await user.type(emailField(), ` ${EMAIL.toUpperCase()} `);
    await user.type(passwordField(), DEFAULT_PASSWORD);
    await user.click(submitButton());

    const notice = await screen.findByRole('status');
    expect(notice).toHaveTextContent(LOGGED_IN_NOTICE);
    await waitFor(() => {
      expect(notice).toHaveFocus();
    });
    expect(router.state.location.pathname).toBe('/');
    const accountNav = screen.getByRole('navigation', { name: 'Account' });
    expect(accountNav).toHaveTextContent(`Signed in as ${EMAIL}, Candidate`);
    expect(within(accountNav).getByRole('button', { name: 'Log out' })).toBeInTheDocument();
    expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).not.toBeNull();
    expect(loginRequests(backend)[0]?.body).toEqual({
      email: EMAIL.toUpperCase(),
      password: DEFAULT_PASSWORD,
    });
  });

  it('returns to the page that required the login', async () => {
    const { router, user } = setUp('/login', { from: '/jobs/7?tab=apply', loginRequired: true });

    expect(screen.getByRole('status')).toHaveTextContent(LOGIN_REQUIRED_MESSAGE);
    await user.type(emailField(), EMAIL);
    await user.type(passwordField(), DEFAULT_PASSWORD);
    await user.click(submitButton());

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/jobs/7');
    });
    expect(router.state.location.search).toBe('?tab=apply');
  });

  it('restores where the target page was opened from and passes it on to registration', async () => {
    const results = '/jobs?q=engineer&page=2';
    const { router, user } = setUp('/login', { from: '/jobs/7', fromState: { from: results } });

    expect(screen.getByRole('link', { name: 'Create an account' })).toHaveAttribute(
      'href',
      '/register',
    );
    await user.type(emailField(), EMAIL);
    await user.type(passwordField(), DEFAULT_PASSWORD);
    await user.click(submitButton());

    await screen.findByText(LOGGED_IN_NOTICE);
    expect(router.state.location.pathname).toBe('/jobs/7');
    expect(router.state.location.state).toEqual({ from: results, notice: LOGGED_IN_NOTICE });
  });

  it('switches to registration in place, keeping the return information', async () => {
    const state = { from: '/jobs/7', fromState: { from: '/jobs?page=2' } };
    const { router, user } = setUp('/login', state);

    await user.click(screen.getByRole('link', { name: 'Create an account' }));

    expect(router.state.location.pathname).toBe('/register');
    expect(router.state.historyAction).toBe('REPLACE');
    expect(router.state.location.state).toEqual(state);
  });

  it('never redirects to another site after logging in', async () => {
    const { router, user } = setUp('/login', { from: '//evil.example/phish' });

    await user.type(emailField(), EMAIL);
    await user.type(passwordField(), DEFAULT_PASSWORD);
    await user.click(submitButton());

    await screen.findByText(LOGGED_IN_NOTICE);
    expect(router.state.location.pathname).toBe('/');
  });

  it('validates required fields before sending and focuses the first invalid one', async () => {
    const { backend, user } = setUp();

    await user.click(submitButton());

    expect(emailField()).toHaveFocus();
    expect(emailField()).toHaveAttribute('aria-invalid', 'true');
    expect(emailField()).toHaveAccessibleDescription('Enter your email address.');
    expect(passwordField()).toHaveAccessibleDescription('Enter your password.');
    expect(loginRequests(backend)).toHaveLength(0);

    await expectNoAccessibilityViolations();
  });

  it('clears a field error as soon as the field is corrected', async () => {
    const { user } = setUp();
    await user.click(submitButton());

    await user.type(emailField(), 'a');

    expect(emailField()).not.toHaveAttribute('aria-invalid');
    expect(screen.queryByText('Enter your email address.')).not.toBeInTheDocument();
    expect(screen.getByText('Enter your password.')).toBeInTheDocument();
  });

  it('reports incorrect credentials without revealing which one was wrong', async () => {
    const { router, user } = setUp();

    await user.type(emailField(), EMAIL);
    await user.type(passwordField(), 'not-the-password');
    await user.click(submitButton());

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(INVALID_CREDENTIALS_DETAIL);
    expect(alert).toHaveFocus();
    expect(router.state.location.pathname).toBe('/login');
    expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
    expect(screen.getByRole('navigation', { name: 'Account' })).toHaveTextContent('Log in');
  });

  it.each([
    [
      'the server fails',
      () => jsonResponse(503, { detail: 'Service unavailable' }),
      SERVER_ERROR_MESSAGE,
    ],
    [
      'the network fails',
      () => {
        throw new TypeError('Failed to fetch');
      },
      NETWORK_ERROR_MESSAGE,
    ],
  ])('shows an understandable error when %s', async (_case, respond, message) => {
    const { backend, user } = setUp();
    backend.respondWith('POST /api/auth/login', respond);

    await user.type(emailField(), EMAIL);
    await user.type(passwordField(), DEFAULT_PASSWORD);
    await user.click(submitButton());

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
  });

  it('shows progress and ignores repeated submissions while logging in', async () => {
    const { backend, user } = setUp();
    let respond: (response: Response) => void = () => undefined;
    backend.respondWith(
      'POST /api/auth/login',
      () =>
        new Promise<Response>((resolve) => {
          respond = resolve;
        }),
    );

    await user.type(emailField(), EMAIL);
    await user.type(passwordField(), DEFAULT_PASSWORD);
    await user.click(submitButton());

    const button = screen.getByRole('button', { name: 'Logging in…' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveFocus();
    await user.click(button);
    await user.type(passwordField(), '{Enter}');
    expect(loginRequests(backend)).toHaveLength(1);

    respond(jsonResponse(401, { detail: INVALID_CREDENTIALS_DETAIL }));
    expect(await screen.findByRole('alert')).toHaveTextContent(INVALID_CREDENTIALS_DETAIL);
    expect(screen.getByRole('button', { name: 'Log in' })).not.toHaveAttribute('aria-disabled');
  });

  it('lets the user show and hide the password', async () => {
    const { user } = setUp();
    await user.type(passwordField(), 'secret');

    await user.click(screen.getByRole('button', { name: 'Show password' }));
    expect(passwordField()).toHaveAttribute('type', 'text');

    await user.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(passwordField()).toHaveAttribute('type', 'password');
  });

  it('explains that an expired session must be renewed', async () => {
    const backend = installFakeBackend();
    const account = backend.addAccount({ email: EMAIL, role: 'Employer' });
    storeSessionFor(backend, account);
    backend.invalidateTokens();

    renderRoute('/login');

    expect(await screen.findByText(SESSION_ENDED_MESSAGE)).toBeInTheDocument();
  });

  it('sends an already logged-in user on to the target page', async () => {
    const backend = installFakeBackend();
    const account = backend.addAccount({ email: EMAIL, role: 'Employer' });
    storeSessionFor(backend, account);

    const { router } = renderRoute('/login');

    expect(screen.getByText('Checking your session…')).toBeInTheDocument();
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/');
    });
    expect(screen.queryByText(LOGGED_IN_NOTICE)).not.toBeInTheDocument();
  });

  it('keeps where the target page was opened from for an already logged-in user', async () => {
    const backend = installFakeBackend();
    const account = backend.addAccount({ email: EMAIL, role: 'Candidate' });
    storeSessionFor(backend, account);

    const { router } = renderRoute('/login', {
      state: { from: '/jobs/7', fromState: { from: '/jobs?page=2' } },
    });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/jobs/7');
    });
    expect(router.state.location.state).toEqual({ from: '/jobs?page=2' });
  });
});
