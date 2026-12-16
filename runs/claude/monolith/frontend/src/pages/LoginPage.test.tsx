import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { SESSION_STORAGE_KEY } from '../features/auth/sessionStorage';
import { expectNoAccessibilityViolations } from '../test/accessibility';
import {
  CANDIDATE,
  EMPLOYER,
  errorResponse,
  storeSession,
  tokenResponse,
  userResponse,
} from '../test/auth';
import { mockFetch, recordedRequest } from '../test/http';
import { renderRoute } from '../test/renderRoute';

const PASSWORD = 'a-good-password';

async function fillInAndSubmit(email: string, password: string) {
  const user = userEvent.setup();
  if (email) {
    await user.type(screen.getByLabelText('Email address'), email);
  }
  if (password) {
    await user.type(screen.getByLabelText('Password'), password);
  }
  await user.click(screen.getByRole('button', { name: 'Log in' }));
  return user;
}

describe('login page', () => {
  it('shows a labelled login form with a link to registration', async () => {
    renderRoute('/login');

    expect(screen.getByRole('heading', { level: 1, name: 'Log in' })).toBeInTheDocument();
    expect(screen.getByLabelText('Email address')).toHaveAttribute('autocomplete', 'username');
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password');
    expect(screen.getByRole('link', { name: 'Create an account' })).toHaveAttribute(
      'href',
      '/register',
    );
    expect(document.title).toBe('Log in · JobBoard');
    await expectNoAccessibilityViolations();
  });

  it('validates the form before sending anything and focuses the first problem', async () => {
    const fetchMock = mockFetch();
    renderRoute('/login');

    await fillInAndSubmit('', '');

    const email = screen.getByLabelText('Email address');
    expect(email).toHaveAttribute('aria-invalid', 'true');
    expect(email).toHaveAccessibleDescription('Enter your email address.');
    expect(screen.getByLabelText('Password')).toHaveAccessibleDescription('Enter your password.');
    expect(email).toHaveFocus();
    expect(fetchMock).not.toHaveBeenCalled();
    await expectNoAccessibilityViolations();
  });

  it('updates validation messages while the user corrects the form', async () => {
    mockFetch();
    renderRoute('/login');
    const user = await fillInAndSubmit('not-an-email', PASSWORD);
    const email = screen.getByLabelText('Email address');
    expect(email).toHaveAccessibleDescription(
      'Enter a valid email address, such as name@example.com.',
    );

    await user.clear(email);
    await user.type(email, CANDIDATE.email);

    expect(email).not.toHaveAttribute('aria-invalid');
  });

  it('logs in, stores the access token, and opens the account page', async () => {
    const fetchMock = mockFetch(tokenResponse('issued-token', 3600), userResponse(CANDIDATE));
    renderRoute('/login');

    await fillInAndSubmit(`  ${CANDIDATE.email} `, PASSWORD);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'My account' }),
    ).toBeInTheDocument();
    expect(recordedRequest(fetchMock, 0).json).toEqual({
      email: CANDIDATE.email,
      password: PASSWORD,
    });
    expect(recordedRequest(fetchMock, 1).headers.get('Authorization')).toBe('Bearer issued-token');
    const stored = JSON.parse(window.localStorage.getItem(SESSION_STORAGE_KEY) ?? '{}') as unknown;
    expect(stored).toMatchObject({ accessToken: 'issued-token' });
    expect(screen.getByRole('link', { name: 'My account' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Log in' })).not.toBeInTheDocument();
  });

  it('shows progress while logging in', async () => {
    mockFetch('pending');
    renderRoute('/login');

    await fillInAndSubmit(CANDIDATE.email, PASSWORD);

    expect(screen.getByRole('button', { name: 'Logging in…' })).toBeInTheDocument();
  });

  it('explains rejected credentials without revealing which part was wrong', async () => {
    mockFetch(errorResponse(401, 'Incorrect email address or password.'));
    renderRoute('/login');

    await fillInAndSubmit(CANDIDATE.email, 'wrong-password');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Incorrect email address or password');
    expect(screen.getByLabelText('Email address')).toHaveValue(CANDIDATE.email);
    expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
    await expectNoAccessibilityViolations();
  });

  it('explains connection problems', async () => {
    mockFetch(new TypeError('Failed to fetch'));
    renderRoute('/login');

    await fillInAndSubmit(CANDIDATE.email, PASSWORD);

    expect(await screen.findByRole('alert')).toHaveTextContent('We could not reach JobBoard');
  });

  it('hides server error details', async () => {
    mockFetch(errorResponse(500, 'psycopg.OperationalError: connection refused'));
    renderRoute('/login');

    await fillInAndSubmit(CANDIDATE.email, PASSWORD);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Something went wrong on our side');
    expect(alert).not.toHaveTextContent('psycopg');
  });

  it('can reveal the typed password', async () => {
    renderRoute('/login');
    const user = userEvent.setup();
    const toggle = screen.getByRole('button', { name: 'Show password' });

    await user.click(toggle);

    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'text');
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
  });

  it('returns to the protected page that required the login', async () => {
    mockFetch(tokenResponse(), userResponse(EMPLOYER));
    renderRoute('/account');

    expect(await screen.findByRole('status')).toHaveTextContent('Log in to continue');
    await fillInAndSubmit(EMPLOYER.email, PASSWORD);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'My account' }),
    ).toBeInTheDocument();
    expect(screen.getByText(EMPLOYER.email)).toBeInTheDocument();
  });

  it('sends users who are already logged in to their account', async () => {
    storeSession();
    mockFetch(userResponse(CANDIDATE));
    renderRoute('/login');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'My account' }),
    ).toBeInTheDocument();
  });
});
