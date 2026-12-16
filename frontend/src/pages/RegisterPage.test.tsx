import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { expectNoAccessibilityViolations } from '../test/accessibility';
import { EMPLOYER, errorResponse, tokenResponse, userResponse } from '../test/auth';
import { mockFetch, recordedRequest } from '../test/http';
import { renderRoute } from '../test/renderRoute';

const PASSWORD = 'a-good-password';

async function register({
  role,
  email,
  password,
}: {
  role?: 'Candidate' | 'Employer';
  email?: string;
  password?: string;
}) {
  const user = userEvent.setup();
  if (role) {
    await user.click(screen.getByRole('radio', { name: role }));
  }
  if (email) {
    await user.type(screen.getByLabelText('Email address'), email);
  }
  if (password) {
    await user.type(screen.getByLabelText('Password'), password);
  }
  await user.click(screen.getByRole('button', { name: 'Create account' }));
  return user;
}

describe('registration page', () => {
  it('offers both account types with descriptions', async () => {
    renderRoute('/register');

    expect(
      screen.getByRole('heading', { level: 1, name: 'Create your account' }),
    ).toBeInTheDocument();
    const group = screen.getByRole('group', { name: 'Account type' });
    expect(within(group).getByRole('radio', { name: 'Candidate' })).toHaveAccessibleDescription(
      'Look for jobs, apply, and follow your applications.',
    );
    expect(within(group).getByRole('radio', { name: 'Employer' })).toHaveAccessibleDescription(
      'Publish jobs, review candidates, and manage applications.',
    );
    expect(screen.getByLabelText('Password')).toHaveAccessibleDescription('At least 8 characters.');
    expect(within(screen.getByRole('main')).getByRole('link', { name: 'Log in' })).toHaveAttribute(
      'href',
      '/login',
    );
    await expectNoAccessibilityViolations();
  });

  it('validates every field before sending anything', async () => {
    const fetchMock = mockFetch();
    renderRoute('/register');

    await register({});

    expect(screen.getByRole('group', { name: 'Account type' })).toHaveAccessibleDescription(
      'Choose an account type.',
    );
    // Screen readers that announce only the focused radio also hear the error.
    expect(screen.getByRole('radio', { name: /^Candidate/ })).toHaveAccessibleDescription(
      /Choose an account type\.$/,
    );
    expect(screen.getByLabelText('Email address')).toHaveAccessibleDescription(
      'Enter your email address.',
    );
    expect(screen.getByLabelText('Password')).toHaveAccessibleDescription(
      'At least 8 characters. Enter a password.',
    );
    expect(screen.getByRole('radio', { name: 'Candidate' })).toHaveFocus();
    expect(fetchMock).not.toHaveBeenCalled();
    await expectNoAccessibilityViolations();
  });

  it('requires a password of at least eight characters', async () => {
    const fetchMock = mockFetch();
    renderRoute('/register');

    await register({ role: 'Candidate', email: 'new@example.com', password: '1234567' });

    const password = screen.getByLabelText('Password');
    expect(password).toHaveAttribute('aria-invalid', 'true');
    expect(password).toHaveAccessibleDescription(
      'At least 8 characters. This password is too short.',
    );
    expect(password).toHaveFocus();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('creates the account, logs in, and welcomes the new user', async () => {
    const fetchMock = mockFetch(
      userResponse(EMPLOYER, 201),
      tokenResponse('new-token'),
      userResponse(EMPLOYER),
    );
    renderRoute('/register');

    await register({ role: 'Employer', email: EMPLOYER.email, password: PASSWORD });

    expect(await screen.findByRole('status')).toHaveTextContent('Welcome to JobBoard!');
    expect(screen.getByRole('heading', { level: 1, name: 'My account' })).toBeInTheDocument();
    expect(recordedRequest(fetchMock, 0)).toMatchObject({
      url: '/api/auth/register',
      json: { email: EMPLOYER.email, password: PASSWORD, role: 'Employer' },
    });
    expect(recordedRequest(fetchMock, 1)).toMatchObject({
      url: '/api/auth/login',
      json: { email: EMPLOYER.email, password: PASSWORD },
    });
  });

  it('points out an email address that is already registered', async () => {
    mockFetch(errorResponse(409, 'An account with this email address already exists.'));
    renderRoute('/register');

    await register({ role: 'Candidate', email: 'taken@example.com', password: PASSWORD });

    const email = screen.getByLabelText('Email address');
    expect(email).toHaveAttribute('aria-invalid', 'true');
    expect(email).toHaveAccessibleDescription(
      'An account with this email address already exists. Log in or use another address.',
    );
    expect(email).toHaveFocus();
  });

  it('marks fields that the API rejected', async () => {
    mockFetch(
      errorResponse(422, [{ loc: ['body', 'email'], msg: 'Value error', type: 'value_error' }]),
    );
    renderRoute('/register');

    await register({ role: 'Candidate', email: 'odd@example.com', password: PASSWORD });

    expect(await screen.findByRole('alert')).toHaveTextContent('Some details are not valid');
    expect(screen.getByLabelText('Email address')).toHaveAttribute('aria-invalid', 'true');
  });

  it('asks to log in when the account was created but the automatic login failed', async () => {
    mockFetch(userResponse(EMPLOYER, 201), new TypeError('Failed to fetch'));
    renderRoute('/register');

    await register({ role: 'Employer', email: EMPLOYER.email, password: PASSWORD });

    expect(await screen.findByRole('heading', { level: 1, name: 'Log in' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Your account has been created');
  });
});
