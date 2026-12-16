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

const SAMPLE_JOB = {
  id: 'job-1',
  employer_id: 'emp-1',
  title: 'Senior Backend Engineer',
  company_name: 'Acme Labs',
  description:
    'Build reliable distributed services and APIs for a modern recruitment platform in Python.',
  location: 'Milan, Italy',
  work_mode: 'Hybrid',
  employment_type: 'Full-time',
  status: 'Published',
  created_at: '2026-12-16T18:00:00+00:00',
  updated_at: '2026-12-16T18:00:00+00:00',
};

describe('JobBoard frontend foundation and public landing', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders semantic landmarks and published jobs from /api/jobs', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          items: [SAMPLE_JOB],
          page: 1,
          page_size: 10,
          total: 1,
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
      expect(screen.getByRole('link', { name: 'Senior Backend Engineer' })).toBeInTheDocument();
    });

    expect(screen.getByText(/Acme Labs · Milan, Italy/)).toBeInTheDocument();
    expect(screen.getByText(/showing 1–1 of 1 published job/i)).toBeInTheDocument();
  });

  it('renders an empty state when no published jobs exist', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({ items: [], page: 1, page_size: 10, total: 0 }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    renderApp();

    expect(await screen.findByText(/no published jobs yet/i)).toBeInTheDocument();
  });

  it('shows a user-friendly error state on network failure and recovers on retry', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ items: [SAMPLE_JOB], page: 1, page_size: 10, total: 1 }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    renderApp();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/unable to reach the jobboard api gateway/i);

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /retry/i }));

    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'Senior Backend Engineer' })).toBeInTheDocument();
    });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});
