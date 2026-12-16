import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { ProtectedRoute } from '../components/auth/ProtectedRoute';
import { ACCESS_TOKEN_STORAGE_KEY, AuthProvider } from '../context/AuthContext';

function renderApp(initialEntries: string[] = ['/']) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('Accounts and access workflows', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('validates registration fields client-side and registers a new Employer account', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          id: 'user-employer-1',
          email: 'recruiter@acme.com',
          role: 'Employer',
          created_at: '2026-12-16T21:00:00+00:00',
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    renderApp(['/register']);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(/email address/i), 'invalid-email');
    await user.type(screen.getByLabelText(/^password/i), 'short');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    expect(screen.getByText(/enter a valid email address/i)).toBeInTheDocument();
    expect(screen.getByText(/must be at least 8 characters long/i)).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText(/email address/i));
    await user.type(screen.getByLabelText(/email address/i), 'recruiter@acme.com');
    await user.clear(screen.getByLabelText(/^password/i));
    await user.type(screen.getByLabelText(/^password/i), 'strongpassword123');
    await user.click(screen.getByRole('radio', { name: /employer/i }));
    await user.click(screen.getByRole('button', { name: /create account/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /sign in to jobboard/i })).toBeInTheDocument();
    });
    expect(screen.getByRole('status')).toHaveTextContent(
      /account created for recruiter@acme\.com \(Employer\)/i,
    );
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/auth/register',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          email: 'recruiter@acme.com',
          password: 'strongpassword123',
          role: 'Employer',
        }),
      }),
    );
  });

  it('displays server 409 conflict error when registering with a duplicate email', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({ detail: 'An account with this email address already exists.' }),
        { status: 409, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    renderApp(['/register']);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(/email address/i), 'duplicate@example.com');
    await user.type(screen.getByLabelText(/^password/i), 'password1234');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/already exists/i);
  });

  it('signs in, stores token, renders account profile, and clears auth state on logout', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          access_token: 'jwt-token-value',
          token_type: 'bearer',
          expires_in: 3600,
          user: {
            id: 'user-cand-1',
            email: 'candidate@example.com',
            role: 'Candidate',
            created_at: '2026-12-16T21:00:00+00:00',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    renderApp(['/login']);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(/email address/i), 'candidate@example.com');
    await user.type(screen.getByLabelText(/^password/i), 'password1234');
    await user.click(screen.getByRole('button', { name: /^sign in$/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /your account/i })).toBeInTheDocument();
    });
    expect(window.localStorage.getItem(ACCESS_TOKEN_STORAGE_KEY)).toBe('jwt-token-value');
    expect(screen.getAllByText('candidate@example.com').length).toBeGreaterThanOrEqual(1);

    // Client-side logout clears token and navigates to /login
    const signOutButtons = screen.getAllByRole('button', { name: /sign out/i });
    await user.click(signOutButtons[0]);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /sign in to jobboard/i })).toBeInTheDocument();
    });
    expect(window.localStorage.getItem(ACCESS_TOKEN_STORAGE_KEY)).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent(/you have been signed out/i);
    expect(screen.queryByRole('link', { name: /^account$/i })).not.toBeInTheDocument();
  });

  it('redirects unauthenticated users from protected /account route to /login', async () => {
    renderApp(['/account']);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /sign in to jobboard/i })).toBeInTheDocument();
    });
    expect(screen.getByRole('status')).toHaveTextContent(/please sign in to access that page/i);
  });

  it('hydrates persisted token via /api/auth/me and clears expired 401 token automatically', async () => {
    window.localStorage.setItem(ACCESS_TOKEN_STORAGE_KEY, 'expired-jwt');
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ detail: 'Invalid or expired access token.' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    renderApp(['/account']);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /sign in to jobboard/i })).toBeInTheDocument();
    });
    expect(window.localStorage.getItem(ACCESS_TOKEN_STORAGE_KEY)).toBeNull();
  });

  it('enforces role-based protection in ProtectedRoute for unauthorized roles', async () => {
    window.localStorage.setItem(ACCESS_TOKEN_STORAGE_KEY, 'candidate-jwt');
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          id: 'user-cand-1',
          email: 'candidate@example.com',
          role: 'Candidate',
          created_at: '2026-12-16T21:00:00+00:00',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    render(
      <MemoryRouter initialEntries={['/employer-only']}>
        <AuthProvider>
          <Routes>
            <Route
              path="/employer-only"
              element={
                <ProtectedRoute allowedRoles={['Employer']}>
                  <div>Employer Workspace</div>
                </ProtectedRoute>
              }
            />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/does not have access to this section/i);
    expect(screen.queryByText('Employer Workspace')).not.toBeInTheDocument();
  });

  it('accepts RFC 2606 .test email addresses on register and login forms', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'user-test-1',
            email: 'candidate@example.test',
            role: 'Candidate',
            created_at: '2026-12-16T22:00:00+00:00',
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            access_token: 'test-domain-jwt',
            token_type: 'bearer',
            expires_in: 3600,
            user: {
              id: 'user-test-1',
              email: 'candidate@example.test',
              role: 'Candidate',
              created_at: '2026-12-16T22:00:00+00:00',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    renderApp(['/register']);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(/email address/i), 'candidate@example.test');
    await user.type(screen.getByLabelText(/^password/i), 'password123');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /sign in to jobboard/i })).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText(/^password/i), 'password123');
    await user.click(screen.getByRole('button', { name: /^sign in$/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /your account/i })).toBeInTheDocument();
    });
    expect(screen.getAllByText('candidate@example.test').length).toBeGreaterThanOrEqual(1);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});
