import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { AuthProvider } from '../context/AuthContext';

function renderApp(initialEntries: string[] = ['/']) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('JobBoard frontend foundation', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders semantic landmarks and operational service status when /api/health returns 200', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          status: 'ok',
          services: {
            identity: { status: 'ok', database: 'ok' },
            jobs: { status: 'ok', database: 'ok' },
            applications: { status: 'ok', database: 'ok' },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    renderApp();

    expect(screen.getByRole('link', { name: /skip to main content/i })).toBeInTheDocument();
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: /primary navigation/i })).toBeInTheDocument();
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('Identity Service')).toBeInTheDocument();
    });

    expect(screen.getByText('Jobs Service')).toBeInTheDocument();
    expect(screen.getByText('Applications Service')).toBeInTheDocument();
    expect(screen.getAllByText('Operational')).toHaveLength(4);
    expect(screen.getAllByText('Connected')).toHaveLength(3);
  });

  it('renders degraded alert state when /api/health returns 503', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          status: 'degraded',
          services: {
            identity: { status: 'ok', database: 'ok' },
            jobs: { status: 'degraded', database: 'unavailable' },
            applications: { status: 'ok', database: 'ok' },
          },
        }),
        { status: 503, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    renderApp();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/one or more services are currently unavailable/i);
    expect(screen.getAllByText('Degraded')).toHaveLength(2);
    expect(screen.getByText('Unavailable')).toBeInTheDocument();
  });

  it('shows a user-friendly error state on network failure and recovers on retry', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            status: 'ok',
            services: {
              identity: { status: 'ok', database: 'ok' },
              jobs: { status: 'ok', database: 'ok' },
              applications: { status: 'ok', database: 'ok' },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    renderApp();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/unable to reach the jobboard api gateway/i);

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /refresh platform availability status/i }));

    await waitFor(() => {
      expect(screen.getAllByText('Operational')).toHaveLength(4);
    });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});
