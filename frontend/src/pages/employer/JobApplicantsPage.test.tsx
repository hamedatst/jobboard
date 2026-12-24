import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  CLOSED_JOB_APPLICATIONS_NOTICE,
  NOT_APPLICATIONS_OWNER_MESSAGE,
} from '../../applications/messages';
import { SESSION_ENDED_MESSAGE } from '../../auth/messages';
import { JOB_NOT_FOUND_TITLE } from '../../jobs/messages';
import { expectNoAccessibilityViolations } from '../../test/axe';
import {
  installFakeBackend,
  jsonResponse,
  NOT_APPLICATIONS_OWNER_DETAIL,
  SAMPLE_COVER_LETTER,
  storeSessionFor,
} from '../../test/fakeBackend';
import { renderRoute } from '../../test/renderRoute';
import type { JobStatus } from '../../types/job';

const LETTER_WITH_PARAGRAPHS = [
  'Dear hiring team,',
  '',
  'I have operated PostgreSQL clusters for six years.',
].join('\n');

function setUp(jobStatus: JobStatus = 'Published') {
  const backend = installFakeBackend();
  const employer = backend.addAccount({ email: 'hiring@example.com', role: 'Employer' });
  const ada = backend.addAccount({ email: 'ada@example.com', role: 'Candidate' });
  const grace = backend.addAccount({ email: 'grace@example.com', role: 'Candidate' });
  const job = backend.addJob(employer, {
    title: 'Backend Developer',
    companyName: 'Acme',
    location: 'Berlin, Germany',
    status: jobStatus,
  });
  const otherJob = backend.addJob(employer, { title: 'Office Manager' });
  const adaApplication = backend.addApplication(job, ada, { coverLetter: LETTER_WITH_PARAGRAPHS });
  const graceApplication = backend.addApplication(job, grace, { resumeUrl: null });
  backend.addApplication(otherJob, ada);
  storeSessionFor(backend, employer);
  return { backend, employer, job, adaApplication, graceApplication, path: applicantsPath(job.id) };
}

function applicantsPath(jobId: number) {
  return `/employer/jobs/${String(jobId)}/applications`;
}

function applicationsRegion() {
  return screen.getByRole('region', { name: 'Applications' });
}

async function applicantEmails() {
  await waitFor(() => {
    expect(within(applicationsRegion()).getByRole('status')).not.toHaveTextContent(/loading/i);
  });
  return within(applicationsRegion())
    .queryAllByRole('heading', { level: 3 })
    .map((heading) => heading.textContent);
}

function applicant(email: string) {
  return screen.getByRole('article', { name: email });
}

describe('JobApplicantsPage', () => {
  it("lists the job's applicants with email, cover letter and résumé link, newest first", async () => {
    const { backend, job, path } = setUp();
    renderRoute(path);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Applicants for “Backend Developer”' }),
    ).toBeInTheDocument();
    expect(document.title).toBe('Applicants for Backend Developer · JobBoard');
    expect(await applicantEmails()).toEqual(['grace@example.com', 'ada@example.com']);
    expect(within(applicationsRegion()).getByRole('status')).toHaveTextContent(
      'Showing 1–2 of 2 applications.',
    );

    const ada = applicant('ada@example.com');
    expect(ada).toHaveTextContent('Applied Dec 10, 2026');
    expect(ada).toHaveTextContent('Application status: Submitted');
    // The full cover letter, with its line breaks (shown with `white-space: pre-line`).
    expect(within(ada).getByText(/Dear hiring team/).textContent).toBe(LETTER_WITH_PARAGRAPHS);
    const resume = within(ada).getByRole('link', {
      name: 'https://example.com/cv.pdf (opens in a new tab)',
    });
    expect(resume).toHaveAttribute('href', 'https://example.com/cv.pdf');
    expect(resume).toHaveAttribute('target', '_blank');
    expect(resume).toHaveAttribute('rel', 'noopener noreferrer');

    const grace = applicant('grace@example.com');
    expect(within(grace).getByText(SAMPLE_COVER_LETTER)).toBeInTheDocument();
    expect(grace).toHaveTextContent('No résumé link provided.');

    expect(screen.getByRole('link', { name: 'View job posting' })).toHaveAttribute(
      'href',
      `/jobs/${String(job.id)}`,
    );
    expect(screen.getByRole('link', { name: 'Back to my jobs' })).toHaveAttribute(
      'href',
      '/employer/jobs',
    );
    const [request] = backend.requestsTo(`GET /api/jobs/${String(job.id)}/applications`);
    expect(request?.authorization).toMatch(/^Bearer /);
    await expectNoAccessibilityViolations();
  });

  it('marks an application as reviewed and announces the change', async () => {
    const { backend, adaApplication, path } = setUp();
    const { user } = renderRoute(path);
    await applicantEmails();
    const item = applicant('ada@example.com');

    await user.selectOptions(
      within(item).getByRole('combobox', { name: 'Change status' }),
      'Reviewed',
    );
    const button = within(item).getByRole('button', { name: 'Update status for ada@example.com' });
    await user.click(button);

    expect(
      await screen.findByText('The application from ada@example.com is now marked as Reviewed.'),
    ).toBeInTheDocument();
    expect(
      backend.requestsTo(`PATCH /api/applications/${String(adaApplication.id)}/status`)[0]?.body,
    ).toEqual({ status: 'Reviewed' });
    expect(backend.application(adaApplication.id)?.status).toBe('Reviewed');
    expect(item).toHaveTextContent('Application status: Reviewed');
    expect(item).toHaveTextContent('status updated Dec 24, 2026');
    expect(applicant('grace@example.com')).toHaveTextContent('Application status: Submitted');
    expect(button).toHaveFocus();
    await expectNoAccessibilityViolations();
  });

  it('can reject an application and set it back to submitted', async () => {
    const { backend, graceApplication, path } = setUp();
    const { user } = renderRoute(path);
    await applicantEmails();
    const item = applicant('grace@example.com');
    const select = within(item).getByRole('combobox', { name: 'Change status' });
    const button = within(item).getByRole('button', {
      name: 'Update status for grace@example.com',
    });

    await user.selectOptions(select, 'Rejected');
    await user.click(button);
    await screen.findByText('The application from grace@example.com is now marked as Rejected.');
    await user.selectOptions(select, 'Submitted');
    await user.click(button);

    expect(
      await screen.findByText('The application from grace@example.com is now marked as Submitted.'),
    ).toBeInTheDocument();
    expect(backend.application(graceApplication.id)?.status).toBe('Submitted');
  });

  it('does not send an unchanged status', async () => {
    const { backend, path } = setUp();
    const { user } = renderRoute(path);
    await applicantEmails();

    await user.click(screen.getByRole('button', { name: 'Update status for ada@example.com' }));

    expect(
      await screen.findByText(
        'The application from ada@example.com is already marked as Submitted.',
      ),
    ).toBeInTheDocument();
    expect(backend.requests.filter(({ method }) => method === 'PATCH')).toHaveLength(0);
  });

  it('shows why a status change failed next to the application', async () => {
    const { backend, adaApplication, path } = setUp();
    backend.respondWith(`PATCH /api/applications/${String(adaApplication.id)}/status`, () =>
      jsonResponse(403, { detail: NOT_APPLICATIONS_OWNER_DETAIL }),
    );
    const { user } = renderRoute(path);
    await applicantEmails();
    const item = applicant('ada@example.com');

    await user.selectOptions(
      within(item).getByRole('combobox', { name: 'Change status' }),
      'Rejected',
    );
    await user.click(
      within(item).getByRole('button', { name: 'Update status for ada@example.com' }),
    );

    expect(await within(item).findByRole('alert')).toHaveTextContent(NOT_APPLICATIONS_OWNER_DETAIL);
    expect(item).toHaveTextContent('Application status: Submitted');
  });

  it('keeps the applications of a closed job reviewable', async () => {
    const { backend, adaApplication, path } = setUp('Closed');
    const { user } = renderRoute(path);

    expect(await screen.findByText(CLOSED_JOB_APPLICATIONS_NOTICE)).toBeInTheDocument();
    expect(await applicantEmails()).toEqual(['grace@example.com', 'ada@example.com']);
    const item = applicant('ada@example.com');
    await user.selectOptions(
      within(item).getByRole('combobox', { name: 'Change status' }),
      'Reviewed',
    );
    await user.click(
      within(item).getByRole('button', { name: 'Update status for ada@example.com' }),
    );

    await screen.findByText('The application from ada@example.com is now marked as Reviewed.');
    expect(backend.application(adaApplication.id)?.status).toBe('Reviewed');
  });

  it('paginates the applicants ten per page', async () => {
    const backend = installFakeBackend();
    const employer = backend.addAccount({ email: 'hiring@example.com', role: 'Employer' });
    const job = backend.addJob(employer, { title: 'Popular Role' });
    for (let number = 1; number <= 12; number += 1) {
      const candidate = backend.addAccount({
        email: `applicant${String(number)}@example.com`,
        role: 'Candidate',
      });
      backend.addApplication(job, candidate);
    }
    storeSessionFor(backend, employer);
    const { user, router } = renderRoute(applicantsPath(job.id));

    expect(await applicantEmails()).toHaveLength(10);
    await user.click(screen.getByRole('link', { name: 'Next page' }));

    expect(await applicantEmails()).toEqual(['applicant2@example.com', 'applicant1@example.com']);
    expect(router.state.location.search).toBe('?page=2');
    expect(screen.getByRole('heading', { level: 2, name: 'Applications' })).toHaveFocus();
  });

  it('explains that a job has no applications yet', async () => {
    const backend = installFakeBackend();
    const employer = backend.addAccount({ email: 'hiring@example.com', role: 'Employer' });
    const job = backend.addJob(employer, { title: 'New Role' });
    storeSessionFor(backend, employer);
    renderRoute(applicantsPath(job.id));

    expect(await screen.findByRole('heading', { name: 'No applications yet' })).toBeInTheDocument();
    expect(
      screen.getByText(/Candidates who apply for this job will be listed here/),
    ).toBeInTheDocument();
    await expectNoAccessibilityViolations();
  });

  it("refuses the applicants of another employer's job", async () => {
    const { backend, job } = setUp();
    storeSessionFor(backend, backend.addAccount({ email: 'rival@example.com', role: 'Employer' }));
    renderRoute(applicantsPath(job.id));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Access denied' }),
    ).toBeInTheDocument();
    expect(screen.getByText(NOT_APPLICATIONS_OWNER_MESSAGE)).toBeInTheDocument();
    expect(screen.queryByText('ada@example.com')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to my jobs' })).toHaveAttribute(
      'href',
      '/employer/jobs',
    );
  });

  it.each(['999', 'abc'])('shows "Job not found" for the job %s', async (jobId) => {
    const backend = installFakeBackend();
    storeSessionFor(backend, backend.addAccount({ email: 'hiring@example.com', role: 'Employer' }));
    renderRoute(`/employer/jobs/${jobId}/applications`);

    expect(
      await screen.findByRole('heading', { level: 1, name: JOB_NOT_FOUND_TITLE }),
    ).toBeInTheDocument();
    expect(document.title).toBe(`${JOB_NOT_FOUND_TITLE} · JobBoard`);
  });

  it('is not available to candidates', async () => {
    const { backend, job } = setUp();
    storeSessionFor(backend, backend.addAccount({ email: 'cand@example.com', role: 'Candidate' }));
    renderRoute(applicantsPath(job.id));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Access denied' }),
    ).toBeInTheDocument();
    expect(backend.requestsTo(`GET /api/jobs/${String(job.id)}/applications`)).toHaveLength(0);
  });

  it('is reached from the job management dashboard', async () => {
    const { job } = setUp();
    const { user, router } = renderRoute('/employer/jobs');

    await user.click(await screen.findByRole('link', { name: 'Applicants for Backend Developer' }));

    expect(router.state.location.pathname).toBe(applicantsPath(job.id));
    expect(await applicantEmails()).toEqual(['grace@example.com', 'ada@example.com']);
  });

  it('ends the session when the API rejects the access token', async () => {
    const { backend, path } = setUp();
    const { router, user } = renderRoute(path);
    await applicantEmails();
    backend.invalidateTokens();

    const item = applicant('ada@example.com');
    await user.selectOptions(
      within(item).getByRole('combobox', { name: 'Change status' }),
      'Reviewed',
    );
    await user.click(
      within(item).getByRole('button', { name: 'Update status for ada@example.com' }),
    );

    expect(await screen.findByText(SESSION_ENDED_MESSAGE)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
  });
});
