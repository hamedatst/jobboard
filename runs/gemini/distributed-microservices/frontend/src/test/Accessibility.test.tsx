import { render, screen } from '@testing-library/react';
import axe from 'axe-core';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { ACCESS_TOKEN_STORAGE_KEY, AuthProvider } from '../context/AuthContext';
import { createFetchRouter, jsonResponse } from './mockFetch';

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

const SAMPLE_JOB = {
  id: 'job-1',
  employer_id: 'emp-1',
  title: 'Senior Backend Engineer',
  company_name: 'Acme Labs',
  description:
    'Design and maintain distributed FastAPI microservices with PostgreSQL and RabbitMQ.',
  location: 'Milan, Italy',
  work_mode: 'Hybrid',
  employment_type: 'Full-time',
  status: 'Published',
  created_at: '2026-12-16T18:00:00+00:00',
  updated_at: '2026-12-16T18:00:00+00:00',
};

const SAMPLE_APPLICATION = {
  id: 'app-1',
  job_id: 'job-1',
  candidate_id: 'cand-1',
  candidate_email: 'candidate@example.test',
  cover_letter: 'I have strong experience in distributed systems and TypeScript engineering.',
  resume_url: 'https://example.test/resume.pdf',
  status: 'Submitted',
  created_at: '2026-12-16T20:00:00+00:00',
  updated_at: '2026-12-16T20:00:00+00:00',
  job_title: 'Senior Backend Engineer',
  company_name: 'Acme Labs',
  job_status: 'Published',
};

async function expectNoAxeViolations(container: HTMLElement) {
  const results = await axe.run(container, {
    rules: {
      // jsdom does not compute painted pixel contrast; contrast is verified via token palette (>= 4.5:1)
      'color-contrast': { enabled: false },
    },
  });
  expect(results.violations).toEqual([]);
}

function renderRoute(route: string) {
  return render(
    <MemoryRouter initialEntries={[route]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('WCAG 2.1 automated accessibility checks across all SRS pages', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('passes axe-core checks on Public Job Listings (/)', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      createFetchRouter((url) => {
        if (url.startsWith('/api/jobs')) {
          return jsonResponse({ items: [SAMPLE_JOB], page: 1, page_size: 10, total: 1 });
        }
        return null;
      }),
    );

    const { container } = renderRoute('/');
    await screen.findByRole('link', { name: 'Senior Backend Engineer' });
    expect(document.title).toContain('Browse Jobs');
    await expectNoAxeViolations(container);
  });

  it('passes axe-core checks on Job Details with Candidate Apply Form (/jobs/:id)', async () => {
    window.localStorage.setItem(ACCESS_TOKEN_STORAGE_KEY, 'cand-token');
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      createFetchRouter((url) => {
        if (url === '/api/auth/me') {
          return jsonResponse(CANDIDATE_USER);
        }
        if (url === '/api/jobs/job-1') {
          return jsonResponse(SAMPLE_JOB);
        }
        return null;
      }),
    );

    const { container } = renderRoute('/jobs/job-1');
    await screen.findByRole('heading', { name: /apply for this job/i });
    expect(document.title).toContain('Senior Backend Engineer');
    await expectNoAxeViolations(container);
  });

  it('passes axe-core checks on Login (/login) and Register (/register)', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(createFetchRouter(() => null));

    const loginView = renderRoute('/login');
    await screen.findByRole('heading', { name: /sign in to jobboard/i });
    expect(document.title).toContain('Sign In');
    await expectNoAxeViolations(loginView.container);
    loginView.unmount();

    const registerView = renderRoute('/register');
    await screen.findByRole('heading', { name: /create your account/i });
    expect(document.title).toContain('Create Account');
    await expectNoAxeViolations(registerView.container);
  });

  it('passes axe-core checks on Account (/account) and Candidate Applications (/applications)', async () => {
    window.localStorage.setItem(ACCESS_TOKEN_STORAGE_KEY, 'cand-token');
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      createFetchRouter((url) => {
        if (url === '/api/auth/me') {
          return jsonResponse(CANDIDATE_USER);
        }
        if (url.startsWith('/api/me/applications')) {
          return jsonResponse({ items: [SAMPLE_APPLICATION], page: 1, page_size: 10, total: 1 });
        }
        return null;
      }),
    );

    const accountView = renderRoute('/account');
    await screen.findByRole('heading', { name: /your account/i });
    expect(document.title).toContain('Your Account');
    await expectNoAxeViolations(accountView.container);
    accountView.unmount();

    const appsView = renderRoute('/applications');
    await screen.findByRole('heading', { name: /my applications/i });
    expect(document.title).toContain('My Applications');
    await expectNoAxeViolations(appsView.container);
  });

  it('passes axe-core checks on Employer Dashboard, Create Job Form, and Applicants List', async () => {
    window.localStorage.setItem(ACCESS_TOKEN_STORAGE_KEY, 'emp-token');
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      createFetchRouter((url) => {
        if (url === '/api/auth/me') {
          return jsonResponse(EMPLOYER_USER);
        }
        if (url.startsWith('/api/employer/jobs')) {
          return jsonResponse({ items: [SAMPLE_JOB], page: 1, page_size: 10, total: 1 });
        }
        if (url === '/api/jobs/job-1') {
          return jsonResponse(SAMPLE_JOB);
        }
        if (url.startsWith('/api/jobs/job-1/applications')) {
          return jsonResponse({ items: [SAMPLE_APPLICATION], page: 1, page_size: 10, total: 1 });
        }
        return null;
      }),
    );

    const dashView = renderRoute('/employer/jobs');
    await screen.findByRole('heading', { name: /manage job postings/i });
    expect(document.title).toContain('Manage Job Postings');
    await expectNoAxeViolations(dashView.container);
    dashView.unmount();

    const formView = renderRoute('/employer/jobs/new');
    await screen.findByRole('heading', { name: /create job posting/i });
    expect(document.title).toContain('Create Job Posting');
    await expectNoAxeViolations(formView.container);
    formView.unmount();

    const applicantsView = renderRoute('/employer/jobs/job-1/applications');
    await screen.findByRole('heading', { name: /candidate@example\.test/i });
    expect(document.title).toContain('Applicants');
    await expectNoAxeViolations(applicantsView.container);
  });
});
