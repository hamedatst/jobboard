import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { AuthProvider } from '../context/AuthContext';
import { createFetchRouter, HEALTHY_PLATFORM_PAYLOAD, jsonResponse } from './mockFetch';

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

describe('JobBoard frontend foundation, public landing, and health status', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders semantic landmarks, published jobs, and live backend health status', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      createFetchRouter((url) => {
        if (url.startsWith('/api/jobs')) {
          return jsonResponse({ items: [SAMPLE_JOB], page: 1, page_size: 10, total: 1 });
        }
        return null;
      }),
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

    // Preserved M1 backend health visibility
    expect(screen.getByText('Platform Health')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getAllByText('Operational')).toHaveLength(4);
    });
    expect(screen.getAllByText('DB: Connected')).toHaveLength(3);
  });

  it('renders degraded backend health warning when /api/health returns 503 and recovers on refresh', async () => {
    let healthy = false;
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      createFetchRouter((url) => {
        if (url === '/api/health') {
          return healthy
            ? jsonResponse(HEALTHY_PLATFORM_PAYLOAD, 200)
            : jsonResponse(
                {
                  status: 'degraded',
                  services: {
                    identity: { status: 'ok', database: 'ok' },
                    jobs: { status: 'degraded', database: 'unavailable' },
                    applications: { status: 'ok', database: 'ok' },
                  },
                },
                503,
              );
        }
        if (url.startsWith('/api/jobs')) {
          return jsonResponse({ items: [], page: 1, page_size: 10, total: 0 });
        }
        return null;
      }),
    );

    renderApp();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/at least one service or postgresql database is currently unavailable/i);
    expect(screen.getByText('DB: Unavailable')).toBeInTheDocument();

    healthy = true;
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /refresh backend health status/i }));

    await waitFor(() => {
      expect(screen.getAllByText('Operational')).toHaveLength(4);
    });
  });

  it('shows a user-friendly error state when jobs fail to load and recovers on retry', async () => {
    let jobsAttempt = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      createFetchRouter((url) => {
        if (url.startsWith('/api/jobs')) {
          jobsAttempt += 1;
          if (jobsAttempt === 1) {
            return Promise.reject(new TypeError('Failed to fetch'));
          }
          return jsonResponse({ items: [SAMPLE_JOB], page: 1, page_size: 10, total: 1 });
        }
        return null;
      }),
    );

    renderApp();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/unable to reach the jobboard api gateway/i);

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /retry/i }));

    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'Senior Backend Engineer' })).toBeInTheDocument();
    });
  });
});
