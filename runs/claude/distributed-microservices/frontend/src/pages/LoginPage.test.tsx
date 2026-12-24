import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import {
  CANDIDATE,
  PASSWORD,
  healthy,
  loginResponse,
  storeSession,
  storedSession,
} from '../test/authFixtures';
import { callsTo, jsonResponse, mockApi, jsonBody } from '../test/fetchMocks';
import { renderRoute } from '../test/renderRoute';

async function fillAndSubmit(email: string, password: string) {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Email address'), email);
  await user.type(screen.getByLabelText('Password'), password);
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
  return user;
}

describe('login page', () => {
  it('offers labelled fields and a way to create an account', async () => {
    mockApi({});
    renderRoute('/login');

    expect(screen.getByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
    expect(screen.getByLabelText('Email address')).toHaveAttribute('autocomplete', 'email');
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password');
    expect(screen.getByRole('link', { name: 'Create an account' })).toHaveAttribute(
      'href',
      '/register',
    );
    await waitFor(() => {
      expect(document.title).toBe('Sign in · JobBoard');
    });
  });

  it('validates required fields without contacting the server', async () => {
    const fetchMock = mockApi({});
    const user = userEvent.setup();
    renderRoute('/login');

    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    const email = screen.getByLabelText('Email address');
    expect(email).toHaveFocus();
    expect(email).toHaveAttribute('aria-invalid', 'true');
    expect(email).toHaveAccessibleDescription('Enter your email address.');
    expect(screen.getByLabelText('Password')).toHaveAccessibleDescription('Enter your password.');
    expect(fetchMock).not.toHaveBeenCalled();

    await user.type(email, 'ada@example.com');
    expect(email).not.toHaveAttribute('aria-invalid');
  });

  it('signs in, stores the session and shows the account in the header', async () => {
    const fetchMock = mockApi({
      'POST /api/auth/login': () => loginResponse(CANDIDATE, 'issued-token'),
      'GET /api/health': healthy,
    });
    const { router } = renderRoute('/login');

    await fillAndSubmit('  ada@example.com ', PASSWORD);

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/');
    });
    const [request] = callsTo(fetchMock, 'POST /api/auth/login');
    expect(jsonBody(request)).toEqual({
      email: 'ada@example.com',
      password: PASSWORD,
    });
    expect(storedSession()).toMatchObject({ accessToken: 'issued-token', user: CANDIDATE });
    const nav = screen.getByRole('navigation', { name: 'Account' });
    expect(
      within(nav).getByRole('link', { name: 'Your account: ada@example.com, Candidate' }),
    ).toBeInTheDocument();
    expect(within(nav).getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
  });

  it('shows a neutral error for wrong credentials and keeps the email', async () => {
    mockApi({
      'POST /api/auth/login': () => jsonResponse(401, { detail: 'Incorrect email or password.' }),
    });
    const { router } = renderRoute('/login');

    await fillAndSubmit('ada@example.com', 'wrong password');

    expect(await screen.findByRole('alert')).toHaveTextContent('Incorrect email or password.');
    expect(router.state.location.pathname).toBe('/login');
    expect(screen.getByLabelText('Email address')).toHaveValue('ada@example.com');
    expect(storedSession()).toBeNull();
  });

  it('explains when the server cannot be reached', async () => {
    mockApi({
      'POST /api/auth/login': () => {
        throw new TypeError('Failed to fetch');
      },
    });
    renderRoute('/login');

    await fillAndSubmit('ada@example.com', PASSWORD);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'We couldn’t reach JobBoard. Check your connection and try again.',
    );
  });

  it('shows progress while signing in and ignores repeated submissions', async () => {
    let respond: (response: Response) => void = () => undefined;
    const fetchMock = mockApi({});
    fetchMock.mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          respond = resolve;
        }),
    );
    renderRoute('/login');

    const user = await fillAndSubmit('ada@example.com', PASSWORD);
    const button = await screen.findByRole('button', { name: 'Signing in…' });
    await user.click(button);

    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    respond(jsonResponse(401, {}));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  it('sends signed-in users on instead of showing the form', async () => {
    storeSession();
    mockApi({ 'GET /api/auth/me': () => jsonResponse(200, CANDIDATE), 'GET /api/health': healthy });
    const { router } = renderRoute('/login');

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/');
    });
  });
});
