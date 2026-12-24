import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ACCOUNT_CREATED_LOGIN_NOTICE, ACCOUNT_CREATED_NOTICE } from '../../auth/messages';
import { readStoredSession } from '../../auth/sessionStore';
import { expectNoAccessibilityViolations } from '../../test/axe';
import {
  DEFAULT_PASSWORD,
  DUPLICATE_EMAIL_DETAIL,
  installFakeBackend,
  jsonResponse,
  validationErrorResponse,
  type FakeBackend,
} from '../../test/fakeBackend';
import { renderRoute } from '../../test/renderRoute';
import type { Role } from '../../types/user';

const EMAIL = 'grace@example.com';

function setUp(state?: unknown) {
  const backend = installFakeBackend();
  return { backend, ...renderRoute('/register', { state }) };
}

function emailField() {
  return screen.getByRole('textbox', { name: 'Email address' });
}

function passwordField() {
  return screen.getByLabelText('Password');
}

function roleOption(role: Role) {
  return screen.getByRole('radio', { name: role });
}

function submitButton() {
  return screen.getByRole('button', { name: /^creat(e|ing) account/i });
}

function registrationRequests(backend: FakeBackend) {
  return backend.requestsTo('POST /api/auth/register');
}

async function fillIn(
  user: ReturnType<typeof setUp>['user'],
  { email = EMAIL, password = DEFAULT_PASSWORD, role }: { email?: string; password?: string; role?: Role },
) {
  if (email) {
    await user.type(emailField(), email);
  }
  if (password) {
    await user.type(passwordField(), password);
  }
  if (role) {
    await user.click(roleOption(role));
  }
}

describe('RegisterPage', () => {
  it('renders a labelled registration form with both account types', async () => {
    setUp();

    expect(
      screen.getByRole('heading', { level: 1, name: 'Create your account' }),
    ).toBeInTheDocument();
    expect(document.title).toBe('Create account · JobBoard');
    expect(passwordField()).toHaveAttribute('autocomplete', 'new-password');
    expect(passwordField()).toHaveAccessibleDescription('Use at least 8 characters.');
    expect(screen.getByRole('group', { name: 'Account type' })).toBeInTheDocument();
    expect(roleOption('Candidate')).toHaveAccessibleDescription(/apply with a cover letter/i);
    expect(roleOption('Employer')).toHaveAccessibleDescription(/publish job openings/i);
    expect(roleOption('Candidate')).not.toBeChecked();
    expect(roleOption('Employer')).not.toBeChecked();
    expect(within(screen.getByRole('main')).getByRole('link', { name: 'Log in' })).toHaveAttribute(
      'href',
      '/login',
    );

    await expectNoAccessibilityViolations();
  });

  it.each<Role>(['Candidate', 'Employer'])(
    'creates a %s account and logs in',
    async (role) => {
      const { backend, router, user } = setUp();

      await fillIn(user, { email: `  ${EMAIL} `, role });
      await user.click(submitButton());

      expect(await screen.findByText(ACCOUNT_CREATED_NOTICE)).toBeInTheDocument();
      expect(router.state.location.pathname).toBe('/');
      expect(screen.getByRole('navigation', { name: 'Account' })).toHaveTextContent(
        `Signed in as ${EMAIL}, ${role}`,
      );
      expect(readStoredSession()).not.toBeNull();
      expect(registrationRequests(backend)[0]?.body).toEqual({
        email: EMAIL,
        password: DEFAULT_PASSWORD,
        role,
      });
    },
  );

  it('returns to the original page after registering', async () => {
    const { router, user } = setUp({ from: '/jobs/3' });

    await fillIn(user, { role: 'Candidate' });
    await user.click(submitButton());

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/jobs/3');
    });
  });

  it('restores where the original page was opened from after registering', async () => {
    const results = '/jobs?q=engineer&location=berlin&page=2';
    const { router, user } = setUp({ from: '/jobs/3', fromState: { from: results } });

    await fillIn(user, { role: 'Candidate' });
    await user.click(submitButton());

    await screen.findByText(ACCOUNT_CREATED_NOTICE);
    expect(router.state.location.pathname).toBe('/jobs/3');
    expect(router.state.location.state).toEqual({ from: results, notice: ACCOUNT_CREATED_NOTICE });
  });

  it('switches to the login page in place, keeping the return information', async () => {
    const state = { from: '/jobs/3', fromState: { from: '/jobs?page=2' } };
    const { router, user } = setUp(state);

    await user.click(within(screen.getByRole('main')).getByRole('link', { name: 'Log in' }));

    expect(router.state.location.pathname).toBe('/login');
    expect(router.state.historyAction).toBe('REPLACE');
    expect(router.state.location.state).toEqual(state);
  });

  it('validates every field before sending and focuses the first invalid one', async () => {
    const { backend, user } = setUp();

    await fillIn(user, { email: 'grace@example', password: 'short' });
    await user.click(submitButton());

    expect(emailField()).toHaveFocus();
    expect(emailField()).toHaveAccessibleDescription(
      'Enter a valid email address, for example name@example.com.',
    );
    expect(passwordField()).toHaveAttribute('aria-invalid', 'true');
    expect(passwordField()).toHaveAccessibleDescription(
      'Use at least 8 characters. Password must contain at least 8 characters.',
    );
    expect(roleOption('Candidate')).toHaveAccessibleDescription(/Choose an account type\.$/);
    expect(registrationRequests(backend)).toHaveLength(0);

    await expectNoAccessibilityViolations();
  });

  it('accepts a password of exactly eight characters', async () => {
    const { backend, user } = setUp();

    await fillIn(user, { password: '12345678', role: 'Employer' });
    await user.click(submitButton());

    await screen.findByText(ACCOUNT_CREATED_NOTICE);
    expect(registrationRequests(backend)).toHaveLength(1);
  });

  it('moves focus to the account type when it is the only missing field', async () => {
    const { user } = setUp();

    await fillIn(user, {});
    await user.click(submitButton());

    expect(roleOption('Candidate')).toHaveFocus();
    expect(screen.getByText('Choose an account type.')).toBeInTheDocument();

    await user.click(roleOption('Employer'));
    expect(screen.queryByText('Choose an account type.')).not.toBeInTheDocument();
  });

  it('shows a duplicate email address (any letter case) on the email field', async () => {
    const { backend, router, user } = setUp();
    backend.addAccount({ email: EMAIL, role: 'Candidate' });

    await fillIn(user, { email: EMAIL.toUpperCase(), role: 'Employer' });
    await user.click(submitButton());

    await waitFor(() => {
      expect(emailField()).toHaveAccessibleDescription(DUPLICATE_EMAIL_DETAIL);
    });
    expect(emailField()).toHaveFocus();
    expect(router.state.location.pathname).toBe('/register');
    expect(readStoredSession()).toBeNull();
  });

  it('shows validation errors reported by the server on their fields', async () => {
    const { backend, user } = setUp();
    backend.respondWith('POST /api/auth/register', () =>
      validationErrorResponse('password', 'String should have at most 128 characters'),
    );

    await fillIn(user, { role: 'Candidate' });
    await user.click(submitButton());

    await waitFor(() => {
      expect(passwordField()).toHaveAccessibleDescription(
        'Use at least 8 characters. String should have at most 128 characters',
      );
    });
    expect(passwordField()).toHaveFocus();
  });

  it('shows an understandable error when the server is unavailable', async () => {
    const { backend, user } = setUp();
    backend.respondWith('POST /api/auth/register', () =>
      jsonResponse(500, { detail: 'Internal server error' }),
    );

    await fillIn(user, { role: 'Candidate' });
    await user.click(submitButton());

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('JobBoard is temporarily unavailable. Please try again in a moment.');
    expect(alert).toHaveFocus();
  });

  it('asks the user to log in if the account was created but the login failed', async () => {
    const { backend, router, user } = setUp();
    backend.respondWith('POST /api/auth/login', () => {
      throw new TypeError('Failed to fetch');
    });

    await fillIn(user, { role: 'Candidate' });
    await user.click(submitButton());

    expect(await screen.findByText(ACCOUNT_CREATED_LOGIN_NOTICE)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
    expect(screen.getByRole('heading', { level: 1, name: 'Log in' })).toBeInTheDocument();
  });

  it('keeps the return information when it asks the user to log in', async () => {
    const state = { from: '/jobs/3', fromState: { from: '/jobs?page=2' } };
    const { backend, router, user } = setUp(state);
    backend.respondWith('POST /api/auth/login', () => {
      throw new TypeError('Failed to fetch');
    });

    await fillIn(user, { role: 'Candidate' });
    await user.click(submitButton());

    await screen.findByText(ACCOUNT_CREATED_LOGIN_NOTICE);
    expect(router.state.location.state).toEqual({ ...state, notice: ACCOUNT_CREATED_LOGIN_NOTICE });
  });
});
