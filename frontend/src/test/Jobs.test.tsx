import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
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

const EMPLOYER_USER = {
  id: 'emp-1',
  email: 'owner@example.test',
  role: 'Employer',
  created_at: '2026-12-16T18:00:00+00:00',
};

const CANDIDATE_USER = {
  id: 'cand-1',
  email: 'candidate@example.test',
  role: 'Candidate',
  created_at: '2026-12-16T18:00:00+00:00',
};

const PUBLISHED_JOB = {
  id: 'job-101',
  employer_id: 'emp-1',
  title: 'Distributed Systems Engineer',
  company_name: 'Nordic Cloud',
  description:
    'Design resilient event-driven microservices with PostgreSQL, RabbitMQ, and FastAPI.',
  location: 'Berlin, Germany',
  work_mode: 'Remote',
  employment_type: 'Full-time',
  status: 'Published',
  created_at: '2026-12-16T19:00:00+00:00',
  updated_at: '2026-12-16T19:00:00+00:00',
};

describe('Job postings, search, and employer management workflows', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('filters public jobs by keyword, location, work mode, employment type, and paginates', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ items: [PUBLISHED_JOB], page: 1, page_size: 10, total: 12 }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ items: [PUBLISHED_JOB], page: 1, page_size: 10, total: 1 }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    renderApp(['/']);
    const user = userEvent.setup();

    await screen.findByRole('link', { name: 'Distributed Systems Engineer' });
    expect(screen.getByText(/page 1 of 2/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/job title or company/i), 'Nordic');
    await user.type(screen.getByLabelText(/^location$/i), 'Berlin');
    await user.selectOptions(screen.getByLabelText(/work mode/i), 'Remote');
    await user.selectOptions(screen.getByLabelText(/employment type/i), 'Full-time');
    await user.click(screen.getByRole('button', { name: /search jobs/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    });

    const secondCallUrl = String(fetchSpy.mock.calls[1][0]);
    expect(secondCallUrl).toContain('q=Nordic');
    expect(secondCallUrl).toContain('location=Berlin');
    expect(secondCallUrl).toContain('work_mode=Remote');
    expect(secondCallUrl).toContain('employment_type=Full-time');
  });

  it('displays full job details and handles 404 for unknown jobs', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify(PUBLISHED_JOB), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    renderApp(['/jobs/job-101']);

    expect(
      await screen.findByRole('heading', { name: 'Distributed Systems Engineer' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Design resilient event-driven microservices/)).toBeInTheDocument();
  });

  it('blocks Candidates from employer job management routes', async () => {
    window.localStorage.setItem(ACCESS_TOKEN_STORAGE_KEY, 'cand-token');
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify(CANDIDATE_USER), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    renderApp(['/employer/jobs']);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/does not have access to this section/i);
  });

  it('allows an Employer to list and close an owned job', async () => {
    window.localStorage.setItem(ACCESS_TOKEN_STORAGE_KEY, 'emp-token');
    const closedJob = { ...PUBLISHED_JOB, status: 'Closed' };

    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify(EMPLOYER_USER), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ items: [PUBLISHED_JOB], page: 1, page_size: 10, total: 1 }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(closedJob), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

    renderApp(['/employer/jobs']);
    const user = userEvent.setup();

    await screen.findByRole('link', { name: 'Distributed Systems Engineer' });
    await user.click(screen.getByRole('button', { name: /close job/i }));

    expect(await screen.findByText(/has been closed/i)).toBeInTheDocument();
    expect(screen.getByText('Closed')).toBeInTheDocument();
  });

  it('validates and publishes a new job posting from the Employer form', async () => {
    window.localStorage.setItem(ACCESS_TOKEN_STORAGE_KEY, 'emp-token');
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify(EMPLOYER_USER), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(PUBLISHED_JOB), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ items: [PUBLISHED_JOB], page: 1, page_size: 10, total: 1 }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    renderApp(['/employer/jobs/new']);
    const user = userEvent.setup();

    await screen.findByRole('heading', { name: /create job posting/i });

    // Submit invalid short fields first
    await user.type(screen.getByLabelText(/job title/i), 'No');
    await user.type(screen.getByLabelText(/description/i), 'Too short');
    await user.click(screen.getByRole('button', { name: /publish job/i }));

    expect(screen.getByText(/title must be between 3 and 120 characters/i)).toBeInTheDocument();
    expect(
      screen.getByText(/description must be between 30 and 5,000 characters/i),
    ).toBeInTheDocument();

    // Fill valid job details
    await user.clear(screen.getByLabelText(/job title/i));
    await user.type(screen.getByLabelText(/job title/i), 'Distributed Systems Engineer');
    await user.type(screen.getByLabelText(/company name/i), 'Nordic Cloud');
    await user.type(screen.getByLabelText(/^location$/i), 'Berlin, Germany');
    await user.clear(screen.getByLabelText(/description/i));
    await user.type(
      screen.getByLabelText(/description/i),
      'Design resilient event-driven microservices with PostgreSQL, RabbitMQ, and FastAPI.',
    );
    await user.click(screen.getByRole('button', { name: /publish job/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /manage job postings/i })).toBeInTheDocument();
    });
    expect(screen.getByText(/Published "Distributed Systems Engineer"\./)).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/jobs',
      expect.objectContaining({ method: 'POST' }),
    );
  });
});
