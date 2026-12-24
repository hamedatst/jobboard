import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';

import {
  apiApplicant,
  apiCandidateApplication,
  applicationPage,
  pageBody,
} from './applicationFixtures';
import { CANDIDATE, EMPLOYER, healthy, storeSession, unauthorized } from './authFixtures';
import {
  DEGRADED_PLATFORM,
  HEALTHY_PLATFORM,
  jsonResponse,
  mockApi,
  mockFetch,
} from './fetchMocks';
import { apiJob, apiJobs, pageOf } from './jobFixtures';
import { renderRoute } from './renderRoute';

const signedInEmployer = () => jsonResponse(200, EMPLOYER);

/**
 * Automated WCAG checks with axe-core in jsdom. Colour contrast cannot be computed without a
 * rendering engine, so it is verified separately against the design tokens (tokens.test.ts).
 */
async function axeViolations() {
  const results = await axe.run(document.documentElement, {
    rules: { 'color-contrast': { enabled: false } },
  });
  return results.violations.map(({ id, help, nodes }) => ({ id, help, count: nodes.length }));
}

describe('accessibility (axe-core)', () => {
  it('status page with all services operational has no detectable violations', async () => {
    mockFetch(jsonResponse(200, HEALTHY_PLATFORM));
    renderRoute('/status');
    await screen.findByText('All services are operational');

    expect(await axeViolations()).toEqual([]);
  });

  it('status page in a degraded state has no detectable violations', async () => {
    mockFetch(jsonResponse(503, DEGRADED_PLATFORM));
    renderRoute('/status');
    await screen.findByText('Some services are unavailable');

    expect(await axeViolations()).toEqual([]);
  });

  it('job search page with paginated results has no detectable violations', async () => {
    mockApi({ 'GET /api/jobs': pageOf(apiJobs(10), { page: 2, total: 35 }) });
    renderRoute('/?q=job&work_mode=Hybrid&page=2');
    await screen.findByText('Showing 11–20 of 35 jobs.');

    expect(await axeViolations()).toEqual([]);
  });

  it('job search page without results has no detectable violations', async () => {
    mockApi({ 'GET /api/jobs': pageOf([]) });
    renderRoute('/?q=astronaut');
    await screen.findByRole('heading', { name: 'No jobs match your search' });

    expect(await axeViolations()).toEqual([]);
  });

  it('job details page (with the guest sign-in prompt) has no detectable violations', async () => {
    mockApi({ 'GET /api/jobs/7': () => jsonResponse(200, apiJob()) });
    renderRoute('/jobs/7');
    await screen.findByRole('heading', { level: 1, name: 'Backend Engineer' });

    expect(await axeViolations()).toEqual([]);
  });

  it('closed job viewed by its employer has no detectable violations', async () => {
    storeSession(EMPLOYER);
    mockApi({
      'GET /api/auth/me': signedInEmployer,
      'GET /api/jobs/7': () => jsonResponse(200, apiJob({ status: 'Closed' })),
    });
    renderRoute('/jobs/7');
    await screen.findByText('This job is closed');

    expect(await axeViolations()).toEqual([]);
  });

  it('unavailable job page has no detectable violations', async () => {
    mockApi({ 'GET /api/jobs/7': () => jsonResponse(404, { detail: 'Job not found.' }) });
    renderRoute('/jobs/7');
    await screen.findByRole('heading', { level: 1, name: 'This job isn’t available' });

    expect(await axeViolations()).toEqual([]);
  });

  it('employer dashboard with a close confirmation has no detectable violations', async () => {
    storeSession(EMPLOYER);
    mockApi({
      'GET /api/auth/me': signedInEmployer,
      'GET /api/employer/jobs': pageOf(
        [apiJob(), apiJob({ id: 3, title: 'Data Analyst', status: 'Closed' })],
        { pageSize: 1, total: 12 },
      ),
    });
    const user = userEvent.setup();
    renderRoute('/employer/jobs', ['/']);
    await user.click(await screen.findByRole('button', { name: 'Close job: Backend Engineer' }));
    await screen.findByRole('group', { name: /Close this job\?/ });

    expect(await axeViolations()).toEqual([]);
  });

  it('employer dashboard without jobs has no detectable violations', async () => {
    storeSession(EMPLOYER);
    mockApi({ 'GET /api/auth/me': signedInEmployer, 'GET /api/employer/jobs': pageOf([]) });
    renderRoute('/employer/jobs');
    await screen.findByRole('heading', { name: 'You haven’t posted any jobs yet' });

    expect(await axeViolations()).toEqual([]);
  });

  it('job form showing validation errors has no detectable violations', async () => {
    storeSession(EMPLOYER);
    mockApi({ 'GET /api/auth/me': signedInEmployer });
    const user = userEvent.setup();
    renderRoute('/employer/jobs/new');
    await user.click(screen.getByRole('button', { name: 'Publish job' }));
    await screen.findByText('Enter a job title.');

    expect(await axeViolations()).toEqual([]);
  });

  it('edit job form has no detectable violations', async () => {
    storeSession(EMPLOYER);
    mockApi({
      'GET /api/auth/me': signedInEmployer,
      'GET /api/jobs/7': () => jsonResponse(200, apiJob()),
    });
    renderRoute('/employer/jobs/7/edit');
    await screen.findByRole('group', { name: 'Status' });

    expect(await axeViolations()).toEqual([]);
  });

  it('not-found page has no detectable violations', async () => {
    mockApi({});
    renderRoute('/missing');
    await screen.findByRole('heading', { name: 'Page not found' });

    expect(await axeViolations()).toEqual([]);
  });

  it('sign-in page has no detectable violations', async () => {
    mockApi({});
    renderRoute('/login');
    await screen.findByRole('heading', { name: 'Sign in' });

    expect(await axeViolations()).toEqual([]);
  });

  it('registration page showing validation errors has no detectable violations', async () => {
    mockApi({});
    const user = userEvent.setup();
    renderRoute('/register');
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    await screen.findByText('Choose an account type.');

    expect(await axeViolations()).toEqual([]);
  });

  it('account page and signed-in header have no detectable violations', async () => {
    storeSession(CANDIDATE);
    mockApi({ 'GET /api/auth/me': () => jsonResponse(200, CANDIDATE) });
    renderRoute('/account');
    await screen.findByText('Signed in until');

    expect(await axeViolations()).toEqual([]);
  });

  it('session-ended notice has no detectable violations', async () => {
    storeSession(CANDIDATE);
    mockApi({ 'GET /api/auth/me': unauthorized, 'GET /api/health': healthy });
    renderRoute('/status');
    await screen.findByText('Your session has ended');

    expect(await axeViolations()).toEqual([]);
  });

  it('job details with the application form and its errors have no detectable violations', async () => {
    storeSession(CANDIDATE);
    mockApi({
      'GET /api/auth/me': () => jsonResponse(200, CANDIDATE),
      'GET /api/jobs/7': () => jsonResponse(200, apiJob()),
      'GET /api/me/applications': applicationPage([]),
    });
    const user = userEvent.setup();
    renderRoute('/jobs/7');
    await user.click(await screen.findByRole('button', { name: 'Submit application' }));
    await screen.findByText('Write a cover letter.');

    expect(await axeViolations()).toEqual([]);
  });

  it('job details with an existing application have no detectable violations', async () => {
    storeSession(CANDIDATE);
    mockApi({
      'GET /api/auth/me': () => jsonResponse(200, CANDIDATE),
      'GET /api/jobs/7': () => jsonResponse(200, apiJob()),
      'GET /api/me/applications': applicationPage([apiCandidateApplication()]),
    });
    renderRoute('/jobs/7');
    await screen.findByRole('region', { name: 'Your application' });

    expect(await axeViolations()).toEqual([]);
  });

  it('candidate applications dashboard has no detectable violations', async () => {
    storeSession(CANDIDATE);
    mockApi({
      'GET /api/auth/me': () => jsonResponse(200, CANDIDATE),
      'GET /api/me/applications': () =>
        jsonResponse(
          200,
          pageBody(
            [
              apiCandidateApplication({ status: 'Reviewed' }),
              apiCandidateApplication({ id: 30, job_status: 'Closed', status: 'Rejected' }),
            ],
            { total: 12 },
          ),
        ),
    });
    renderRoute('/applications');
    await screen.findByText('Showing 1–2 of 12 applications.');

    expect(await axeViolations()).toEqual([]);
  });

  it('employer applicants page has no detectable violations', async () => {
    storeSession(EMPLOYER);
    mockApi({
      'GET /api/auth/me': signedInEmployer,
      'GET /api/jobs/7': () => jsonResponse(200, apiJob({ status: 'Closed' })),
      'GET /api/jobs/7/applications': applicationPage([
        apiApplicant(),
        apiApplicant({ id: 32, candidate_email: null, resume_url: null, status: 'Rejected' }),
      ]),
    });
    renderRoute('/employer/jobs/7/applications');
    await screen.findByText('2 applicants.');

    expect(await axeViolations()).toEqual([]);
  });

  it('empty candidate dashboard has no detectable violations', async () => {
    storeSession(CANDIDATE);
    mockApi({
      'GET /api/auth/me': () => jsonResponse(200, CANDIDATE),
      'GET /api/me/applications': applicationPage([]),
    });
    renderRoute('/applications');
    await screen.findByRole('heading', { name: 'You haven’t applied for any jobs yet' });

    expect(await axeViolations()).toEqual([]);
  });

  it('another employer’s job management page has no detectable violations', async () => {
    storeSession(EMPLOYER);
    mockApi({
      'GET /api/auth/me': signedInEmployer,
      'GET /api/jobs/7': () => jsonResponse(200, apiJob({ employer_id: 99 })),
    });
    renderRoute('/employer/jobs/7/edit');
    await screen.findByRole('heading', { level: 1, name: 'You can’t edit this job' });

    expect(await axeViolations()).toEqual([]);
  });

  it('job page that failed to load has no detectable violations', async () => {
    mockApi({ 'GET /api/jobs/7': () => jsonResponse(503, { detail: 'Service unavailable.' }) });
    renderRoute('/jobs/7');
    await screen.findByRole('heading', { level: 1, name: 'We couldn’t load this job' });

    expect(await axeViolations()).toEqual([]);
  });

  it('employer dashboard after changing a job’s status has no detectable violations', async () => {
    storeSession(EMPLOYER);
    const job = apiJob({ status: 'Closed' });
    mockApi({
      'GET /api/auth/me': signedInEmployer,
      'GET /api/employer/jobs': pageOf([job], { page: 1, total: 11 }),
      'PATCH /api/jobs/7': () => jsonResponse(200, { ...job, status: 'Published' }),
    });
    const user = userEvent.setup();
    renderRoute('/employer/jobs');
    await user.click(
      await screen.findByRole('button', { name: 'Publish again: Backend Engineer' }),
    );
    await screen.findByText('Job published again. It appears in job search.');

    expect(await axeViolations()).toEqual([]);
  });

  it('registration page with a missing account type has no detectable violations', async () => {
    mockApi({});
    const user = userEvent.setup();
    renderRoute('/register');
    await user.click(await screen.findByRole('button', { name: 'Create account' }));
    await screen.findAllByText(/account type/i);

    expect(await axeViolations()).toEqual([]);
  });
});
