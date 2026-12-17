import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { ACCESS_TOKEN_STORAGE_KEY, AuthProvider } from '../context/AuthContext';
import { createFetchRouter, jsonResponse } from './mockFetch';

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
    const jobSearchUrls: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      createFetchRouter((url) => {
        if (url.startsWith('/api/jobs')) {
          jobSearchUrls.push(url);
          const total = jobSearchUrls.length === 1 ? 12 : 1;
          return jsonResponse({ items: [PUBLISHED_JOB], page: 1, page_size: 10, total });
        }
        return null;
      }),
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
      expect(jobSearchUrls).toHaveLength(2);
    });

    const filteredUrl = jobSearchUrls[1];
    expect(filteredUrl).toContain('q=Nordic');
    expect(filteredUrl).toContain('location=Berlin');
    expect(filteredUrl).toContain('work_mode=Remote');
    expect(filteredUrl).toContain('employment_type=Full-time');
  });

  it('displays full job details and handles 404 for unknown or closed public jobs', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      createFetchRouter((url) => {
        if (url === '/api/jobs/job-101') {
          return jsonResponse(PUBLISHED_JOB);
        }
        if (url === '/api/jobs/closed-job') {
          return jsonResponse({ detail: 'Job posting not found.' }, 404);
        }
        return null;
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
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      createFetchRouter((url) => {
        if (url === '/api/auth/me') {
          return jsonResponse(CANDIDATE_USER);
        }
        return null;
      }),
    );

    renderApp(['/employer/jobs']);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/does not have access to this section/i);
  });

  it('allows an Employer to list and close an owned job', async () => {
    window.localStorage.setItem(ACCESS_TOKEN_STORAGE_KEY, 'emp-token');
    const closedJob = { ...PUBLISHED_JOB, status: 'Closed' };

    vi.spyOn(globalThis, 'fetch').mockImplementation(
      createFetchRouter((url, init) => {
        if (url === '/api/auth/me') {
          return jsonResponse(EMPLOYER_USER);
        }
        if (url.startsWith('/api/employer/jobs')) {
          return jsonResponse({ items: [PUBLISHED_JOB], page: 1, page_size: 10, total: 1 });
        }
        if (url === '/api/jobs/job-101' && init?.method === 'PATCH') {
          return jsonResponse(closedJob);
        }
        return null;
      }),
    );

    renderApp(['/employer/jobs']);
    const user = userEvent.setup();

    await screen.findByRole('link', { name: 'Distributed Systems Engineer' });
    await user.click(screen.getByRole('button', { name: /close job/i }));

    expect(await screen.findByText(/has been closed/i)).toBeInTheDocument();
    expect(screen.getByText('Closed')).toBeInTheDocument();
  });

  it('keeps the employer job list visible when closing a job fails with a server error', async () => {
    window.localStorage.setItem(ACCESS_TOKEN_STORAGE_KEY, 'emp-token');

    vi.spyOn(globalThis, 'fetch').mockImplementation(
      createFetchRouter((url, init) => {
        if (url === '/api/auth/me') {
          return jsonResponse(EMPLOYER_USER);
        }
        if (url.startsWith('/api/employer/jobs')) {
          return jsonResponse({ items: [PUBLISHED_JOB], page: 1, page_size: 10, total: 1 });
        }
        if (url === '/api/jobs/job-101' && init?.method === 'PATCH') {
          return jsonResponse({ detail: 'Database temporarily unavailable.' }, 503);
        }
        return null;
      }),
    );

    renderApp(['/employer/jobs']);
    const user = userEvent.setup();

    await screen.findByRole('link', { name: 'Distributed Systems Engineer' });
    await user.click(screen.getByRole('button', { name: /close job/i }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/database temporarily unavailable/i);
    expect(screen.getByRole('link', { name: 'Distributed Systems Engineer' })).toBeInTheDocument();
  });

  it('validates and publishes a new job posting from the Employer form', async () => {
    window.localStorage.setItem(ACCESS_TOKEN_STORAGE_KEY, 'emp-token');
    let createCalled = false;

    vi.spyOn(globalThis, 'fetch').mockImplementation(
      createFetchRouter((url, init) => {
        if (url === '/api/auth/me') {
          return jsonResponse(EMPLOYER_USER);
        }
        if (url === '/api/jobs' && init?.method === 'POST') {
          createCalled = true;
          return jsonResponse(PUBLISHED_JOB, 201);
        }
        if (url.startsWith('/api/employer/jobs')) {
          return jsonResponse({ items: [PUBLISHED_JOB], page: 1, page_size: 10, total: 1 });
        }
        return null;
      }),
    );

    renderApp(['/employer/jobs/new']);
    const user = userEvent.setup();

    await screen.findByRole('heading', { name: /create job posting/i });

    await user.type(screen.getByLabelText(/job title/i), 'No');
    await user.type(screen.getByLabelText(/description/i), 'Too short');
    await user.click(screen.getByRole('button', { name: /publish job/i }));

    expect(screen.getByText(/title must be between 3 and 120 characters/i)).toBeInTheDocument();
    expect(
      screen.getByText(/description must be between 30 and 5,000 characters/i),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/job title/i)).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText(/job title/i)).toHaveFocus();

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
    expect(createCalled).toBe(true);
  });
});
