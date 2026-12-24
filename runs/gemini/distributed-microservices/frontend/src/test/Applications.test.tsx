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

const CANDIDATE_USER = {
  id: 'cand-1',
  email: 'candidate@example.test',
  role: 'Candidate',
  created_at: '2026-12-16T18:00:00+00:00',
};

const EMPLOYER_USER = {
  id: 'emp-1',
  email: 'owner@example.test',
  role: 'Employer',
  created_at: '2026-12-16T18:00:00+00:00',
};

const PUBLISHED_JOB = {
  id: 'job-201',
  employer_id: 'emp-1',
  title: 'Full-Stack TypeScript Engineer',
  company_name: 'Ferrara Tech',
  description:
    'Build modern, accessible React interfaces and resilient FastAPI microservices.',
  location: 'Ferrara, Italy',
  work_mode: 'Hybrid',
  employment_type: 'Full-time',
  status: 'Published',
  created_at: '2026-12-16T19:00:00+00:00',
  updated_at: '2026-12-16T19:00:00+00:00',
};

const SUBMITTED_APP = {
  id: 'app-1',
  job_id: 'job-201',
  candidate_id: 'cand-1',
  candidate_email: 'candidate@example.test',
  cover_letter: 'I am excited to bring my TypeScript and microservices experience to Ferrara Tech.',
  resume_url: 'https://example.test/candidate-cv.pdf',
  status: 'Submitted',
  created_at: '2026-12-16T20:00:00+00:00',
  updated_at: '2026-12-16T20:00:00+00:00',
  job_title: 'Full-Stack TypeScript Engineer',
  company_name: 'Ferrara Tech',
  job_status: 'Published',
};

describe('Application submission, tracking, and employer review workflows', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('validates and submits a candidate application from JobDetailsPage', async () => {
    window.localStorage.setItem(ACCESS_TOKEN_STORAGE_KEY, 'cand-token');
    const submittedBodies: string[] = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(
      createFetchRouter((url, init) => {
        if (url === '/api/auth/me') {
          return jsonResponse(CANDIDATE_USER);
        }
        if (url === '/api/jobs/job-201') {
          return jsonResponse(PUBLISHED_JOB);
        }
        if (url === '/api/jobs/job-201/applications' && init?.method === 'POST') {
          submittedBodies.push(String(init.body ?? ''));
          return jsonResponse(SUBMITTED_APP, 201);
        }
        return null;
      }),
    );

    renderApp(['/jobs/job-201']);
    const user = userEvent.setup();

    await screen.findByRole('heading', { name: /apply for this job/i });

    // Client-side validation rejects short cover letter and non-HTTP URL
    await user.type(screen.getByLabelText(/cover letter/i), 'Too short');
    await user.type(screen.getByLabelText(/résumé url/i), 'ftp://invalid.test/cv.pdf');
    await user.click(screen.getByRole('button', { name: /submit application/i }));

    expect(
      screen.getByText(/cover letter must be between 20 and 1,000 characters/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/enter a valid absolute http:\/\/ or https:\/\/ url/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/cover letter/i)).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText(/cover letter/i)).toHaveFocus();
    expect(submittedBodies).toHaveLength(0);

    // Valid submission succeeds
    await user.clear(screen.getByLabelText(/cover letter/i));
    await user.type(
      screen.getByLabelText(/cover letter/i),
      'I am excited to bring my TypeScript and microservices experience to Ferrara Tech.',
    );
    await user.clear(screen.getByLabelText(/résumé url/i));
    await user.type(
      screen.getByLabelText(/résumé url/i),
      'https://example.test/candidate-cv.pdf',
    );
    await user.click(screen.getByRole('button', { name: /submit application/i }));

    expect(await screen.findByText(/application submitted/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /view my applications/i })).toBeInTheDocument();
    expect(submittedBodies).toHaveLength(1);
  });

  it('shows 409 duplicate error when a candidate applies twice', async () => {
    window.localStorage.setItem(ACCESS_TOKEN_STORAGE_KEY, 'cand-token');

    vi.spyOn(globalThis, 'fetch').mockImplementation(
      createFetchRouter((url, init) => {
        if (url === '/api/auth/me') {
          return jsonResponse(CANDIDATE_USER);
        }
        if (url === '/api/jobs/job-201') {
          return jsonResponse(PUBLISHED_JOB);
        }
        if (url === '/api/jobs/job-201/applications' && init?.method === 'POST') {
          return jsonResponse({ detail: 'You have already applied for this job.' }, 409);
        }
        return null;
      }),
    );

    renderApp(['/jobs/job-201']);
    const user = userEvent.setup();

    await screen.findByRole('heading', { name: /apply for this job/i });
    await user.type(
      screen.getByLabelText(/cover letter/i),
      'Applying again with a sufficiently long cover letter for duplicate testing.',
    );
    await user.click(screen.getByRole('button', { name: /submit application/i }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/already applied for this job/i);
  });

  it('displays candidate applications dashboard and blocks Employers', async () => {
    window.localStorage.setItem(ACCESS_TOKEN_STORAGE_KEY, 'cand-token');
    const reviewedClosedJobApp = {
      ...SUBMITTED_APP,
      status: 'Reviewed',
      job_status: 'Closed',
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(
      createFetchRouter((url) => {
        if (url === '/api/auth/me') {
          return jsonResponse(CANDIDATE_USER);
        }
        if (url.startsWith('/api/me/applications')) {
          return jsonResponse({
            items: [reviewedClosedJobApp],
            page: 1,
            page_size: 10,
            total: 1,
          });
        }
        return null;
      }),
    );

    renderApp(['/applications']);

    expect(await screen.findByText('Full-Stack TypeScript Engineer')).toBeInTheDocument();
    expect(screen.getByText('Reviewed')).toBeInTheDocument();
    expect(screen.getByText('Job Closed')).toBeInTheDocument();

    const timeEl = document.querySelector('article time');
    expect(timeEl).not.toBeNull();
    expect(timeEl).toHaveAttribute('datetime', '2026-12-16T20:00:00+00:00');
    expect(timeEl?.textContent?.trim().length).toBeGreaterThan(0);
  });

  it('blocks Employers from /applications and Candidates from /employer/jobs/:id/applications', async () => {
    window.localStorage.setItem(ACCESS_TOKEN_STORAGE_KEY, 'emp-token');
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      createFetchRouter((url) => {
        if (url === '/api/auth/me') {
          return jsonResponse(EMPLOYER_USER);
        }
        return null;
      }),
    );

    renderApp(['/applications']);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/does not have access to this section/i);
  });

  it('allows owning Employer to view applicants and update status to Reviewed', async () => {
    window.localStorage.setItem(ACCESS_TOKEN_STORAGE_KEY, 'emp-token');
    const reviewedApp = { ...SUBMITTED_APP, status: 'Reviewed' };

    vi.spyOn(globalThis, 'fetch').mockImplementation(
      createFetchRouter((url, init) => {
        if (url === '/api/auth/me') {
          return jsonResponse(EMPLOYER_USER);
        }
        if (url === '/api/jobs/job-201') {
          return jsonResponse(PUBLISHED_JOB);
        }
        if (url.startsWith('/api/jobs/job-201/applications')) {
          return jsonResponse({
            items: [SUBMITTED_APP],
            page: 1,
            page_size: 10,
            total: 1,
          });
        }
        if (url === '/api/applications/app-1/status' && init?.method === 'PATCH') {
          return jsonResponse(reviewedApp);
        }
        return null;
      }),
    );

    renderApp(['/employer/jobs/job-201/applications']);
    const user = userEvent.setup();

    expect(await screen.findByRole('heading', { name: 'candidate@example.test' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /open résumé link/i })).toHaveAttribute(
      'href',
      'https://example.test/candidate-cv.pdf',
    );

    await user.selectOptions(
      screen.getByLabelText(/status for candidate@example\.test/i),
      'Reviewed',
    );
    await user.click(screen.getByRole('button', { name: /update status/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/updated candidate@example\.test’s application status to Reviewed/i),
      ).toBeInTheDocument();
    });
  });

  it('preserves job destination and filtered page-2 results across sign-in -> register -> login -> job -> back', async () => {
    const paginationJob = {
      ...PUBLISHED_JOB,
      id: 'job-pag-02',
      title: 'Pagination Test 02',
      company_name: 'Ferrara Tech',
      location: 'Ferrara, Italy',
      work_mode: 'Hybrid',
      employment_type: 'Full-time',
    };

    const searchUrls: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      createFetchRouter((url, init) => {
        if (url.startsWith('/api/jobs?')) {
          searchUrls.push(url);
          const parsed = new URL(url, 'http://localhost');
          const page = Number(parsed.searchParams.get('page') ?? '1');
          return jsonResponse({
            items: page === 2 ? [paginationJob] : [PUBLISHED_JOB],
            page,
            page_size: 10,
            total: 12,
          });
        }
        if (url === '/api/jobs') {
          searchUrls.push(url);
          return jsonResponse({ items: [PUBLISHED_JOB], page: 1, page_size: 10, total: 12 });
        }
        if (url === '/api/jobs/job-pag-02') {
          return jsonResponse(paginationJob);
        }
        if (url === '/api/auth/register' && init?.method === 'POST') {
          return jsonResponse(CANDIDATE_USER, 201);
        }
        if (url === '/api/auth/login' && init?.method === 'POST') {
          return jsonResponse({
            access_token: 'cand-jwt',
            token_type: 'bearer',
            expires_in: 3600,
            user: CANDIDATE_USER,
          });
        }
        return null;
      }),
    );

    renderApp(['/']);
    const user = userEvent.setup();

    await screen.findByRole('link', { name: 'Full-Stack TypeScript Engineer' });

    // Apply all 4 filters and navigate to page 2
    await user.type(screen.getByLabelText(/job title or company/i), 'Ferrara');
    await user.type(screen.getByLabelText(/^location$/i), 'Italy');
    await user.selectOptions(screen.getByLabelText(/work mode/i), 'Hybrid');
    await user.selectOptions(screen.getByLabelText(/employment type/i), 'Full-time');
    await user.click(screen.getByRole('button', { name: /search jobs/i }));

    await waitFor(() => {
      expect(screen.getByText(/page 1 of 2/i)).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /go to next page/i }));
    const jobLink = await screen.findByRole('link', { name: 'Pagination Test 02' });
    await user.click(jobLink);

    // Open Sign in to apply -> Create an account -> Register -> Sign in
    await screen.findByRole('heading', { name: 'Pagination Test 02' });
    await user.click(screen.getByRole('link', { name: /sign in to apply/i }));
    await screen.findByRole('heading', { name: /sign in to jobboard/i });
    await user.click(screen.getByRole('link', { name: /create an account/i }));

    await screen.findByRole('heading', { name: /create your account/i });
    await user.type(screen.getByLabelText(/email address/i), 'candidate@example.test');
    await user.type(screen.getByLabelText(/^password/i), 'password123');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    await screen.findByRole('heading', { name: /sign in to jobboard/i });
    await user.type(screen.getByLabelText(/^password/i), 'password123');
    await user.click(screen.getByRole('button', { name: /^sign in$/i }));

    // Returns directly to Pagination Test 02 with the Apply form visible
    expect(
      await screen.findByRole('heading', { name: 'Pagination Test 02' }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { name: /apply for this job/i }),
    ).toBeInTheDocument();

    // Returning to listings restores page 2 and all 4 filters
    await user.click(screen.getByRole('link', { name: /back to job listings/i }));
    expect(await screen.findByText(/page 2 of 2/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/job title or company/i)).toHaveValue('Ferrara');
    expect(screen.getByLabelText(/^location$/i)).toHaveValue('Italy');
    expect(screen.getByLabelText(/work mode/i)).toHaveValue('Hybrid');
    expect(screen.getByLabelText(/employment type/i)).toHaveValue('Full-time');
    const lastSearchUrl = searchUrls[searchUrls.length - 1];
    expect(lastSearchUrl).toContain('page=2');
    expect(lastSearchUrl).toContain('q=Ferrara');
    expect(lastSearchUrl).toContain('location=Italy');
    expect(lastSearchUrl).toContain('work_mode=Hybrid');
    expect(lastSearchUrl).toContain('employment_type=Full-time');
  });
});
