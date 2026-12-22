import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { EMPLOYER, PASSWORD, healthy, loginResponse, storedSession } from '../test/authFixtures';
import { callsTo, jsonResponse, mockApi, jsonBody } from '../test/fetchMocks';
import { renderRoute } from '../test/renderRoute';

async function fillForm(email: string, password: string, role?: 'Candidate' | 'Employer') {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Email address'), email);
  await user.type(screen.getByLabelText('Password'), password);
  if (role) {
    await user.click(screen.getByRole('radio', { name: role }));
  }
  return user;
}

function submit(user: ReturnType<typeof userEvent.setup>) {
  return user.click(screen.getByRole('button', { name: 'Create account' }));
}

describe('registration page', () => {
  it('presents email, password and account type with guidance', async () => {
    mockApi({});
    renderRoute('/register');

    expect(
      screen.getByRole('heading', { level: 1, name: 'Create your account' }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toHaveAccessibleDescription('At least 8 characters.');
    expect(screen.getByLabelText('Password')).toHaveAttribute('autocomplete', 'new-password');
    expect(screen.getByRole('group', { name: 'Account type' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Candidate' })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: 'Employer' })).toHaveAccessibleDescription(
      'Publish job openings, manage them and review applicants.',
    );
    await waitFor(() => {
      expect(document.title).toBe('Create an account · JobBoard');
    });
  });

  it('reports all invalid fields and focuses the first one', async () => {
    const fetchMock = mockApi({});
    renderRoute('/register');
    const user = await fillForm('ada@localhost', 'short');

    await submit(user);

    const email = screen.getByLabelText('Email address');
    expect(email).toHaveFocus();
    expect(email).toHaveAccessibleDescription(
      'You’ll use it to sign in. Enter a valid email address, like name@example.com.',
    );
    expect(screen.getByLabelText('Password')).toHaveAccessibleDescription(
      'At least 8 characters. Use at least 8 characters.',
    );
    expect(screen.getByRole('group', { name: 'Account type' })).toHaveAccessibleDescription(
      'Choose an account type.',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('creates the account, signs in and continues as the new user', async () => {
    const fetchMock = mockApi({
      'POST /api/auth/register': () => jsonResponse(201, EMPLOYER),
      'POST /api/auth/login': () => loginResponse(EMPLOYER, 'employer-token'),
      'GET /api/health': healthy,
    });
    const { router } = renderRoute('/register');
    const user = await fillForm(' grace@example.com ', PASSWORD, 'Employer');

    await submit(user);

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/');
    });
    const [registration] = callsTo(fetchMock, 'POST /api/auth/register');
    expect(jsonBody(registration)).toEqual({
      email: 'grace@example.com',
      password: PASSWORD,
      role: 'Employer',
    });
    expect(storedSession()).toMatchObject({ accessToken: 'employer-token', user: EMPLOYER });
    expect(
      screen.getByRole('link', { name: 'Your account: grace@example.com, Employer' }),
    ).toBeInTheDocument();
  });

  it('flags an email address that is already registered', async () => {
    mockApi({
      'POST /api/auth/register': () => jsonResponse(409, { detail: 'exists' }),
    });
    renderRoute('/register');
    const user = await fillForm('grace@example.com', PASSWORD, 'Employer');

    await submit(user);

    const email = screen.getByLabelText('Email address');
    await waitFor(() => {
      expect(email).toHaveFocus();
    });
    expect(email).toHaveAccessibleDescription(
      'You’ll use it to sign in. An account with this email address already exists.',
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('maps server-side validation errors to the form fields', async () => {
    mockApi({
      'POST /api/auth/register': () =>
        jsonResponse(422, {
          detail: [{ loc: ['body', 'password'], msg: 'raw message', type: 'string_too_short' }],
        }),
    });
    renderRoute('/register');
    const user = await fillForm('grace@example.com', PASSWORD, 'Candidate');

    await submit(user);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Some details are missing or invalid. Check the highlighted fields.',
    );
    expect(screen.getByLabelText('Password')).toHaveAccessibleDescription(
      'At least 8 characters. Use 8 to 128 characters.',
    );
    expect(document.body).not.toHaveTextContent('raw message');
  });

  it('asks the user to sign in if the automatic sign-in fails', async () => {
    mockApi({
      'POST /api/auth/register': () => jsonResponse(201, EMPLOYER),
      'POST /api/auth/login': () => jsonResponse(503, {}),
    });
    const { router } = renderRoute('/register');
    const user = await fillForm('grace@example.com', PASSWORD, 'Employer');

    await submit(user);

    expect(await screen.findByText('Your account was created')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
  });

  it('lets the user reveal the password', async () => {
    mockApi({});
    const user = userEvent.setup();
    renderRoute('/register');
    const toggle = screen.getByRole('button', { name: 'Show password' });

    await user.click(toggle);

    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'text');
    await user.click(toggle);
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password');
  });
});
