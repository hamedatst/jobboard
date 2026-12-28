import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { APPLICATION_SUBMITTED_NOTICE } from '../../applications/messages';
import { INVALID_RESUME_URL_MESSAGE } from '../../applications/validation';
import { expectNoAccessibilityViolations } from '../../test/axe';
import {
  DEFAULT_PASSWORD,
  INVALID_RESUME_URL_DETAIL,
  installFakeBackend,
  JOB_CLOSED_DETAIL,
  jsonResponse,
  SAMPLE_COVER_LETTER,
  storeSessionFor,
  validationErrorResponse,
  type FakeAccount,
} from '../../test/fakeBackend';
import { renderRoute } from '../../test/renderRoute';

function setUp(viewer: 'guest' | 'candidate' | 'employer' | 'owner' = 'candidate') {
  const backend = installFakeBackend();
  const employer = backend.addAccount({ email: 'hiring@example.com', role: 'Employer' });
  const candidate = backend.addAccount({ email: 'ada@example.com', role: 'Candidate' });
  const job = backend.addJob(employer, { title: 'Backend Developer' });
  const accounts: Record<typeof viewer, FakeAccount | null> = {
    guest: null,
    candidate,
    employer: backend.addAccount({ email: 'other@example.com', role: 'Employer' }),
    owner: employer,
  };
  const account = accounts[viewer];
  if (account) {
    storeSessionFor(backend, account);
  }
  return { backend, employer, candidate, job, path: `/jobs/${String(job.id)}` };
}

function applyPanel() {
  return screen.getByRole('region', { name: 'Apply for this job' });
}

async function findApplyForm() {
  await screen.findByRole('heading', { level: 1, name: 'Backend Developer' });
  return within(await screen.findByRole('region', { name: 'Apply for this job' })).findByRole(
    'button',
    { name: 'Submit application' },
  );
}

/** Matches a text that contains `text` (e.g. a field error after the field's hint). */
function containing(text: string): RegExp {
  return new RegExp(text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&'));
}

function coverLetterField() {
  return screen.getByRole('textbox', { name: 'Cover letter' });
}

function resumeField() {
  return screen.getByRole('textbox', { name: 'Résumé URL (optional)' });
}

describe('Applying for a job on the job details page', () => {
  it('lets a candidate apply with a cover letter and a résumé link', async () => {
    const { backend, job, path } = setUp();
    const { user } = renderRoute(path);
    await findApplyForm();
    await expectNoAccessibilityViolations();

    await user.click(coverLetterField());
    await user.paste(`  ${SAMPLE_COVER_LETTER}\n`);
    await user.type(resumeField(), 'https://example.com/ada-cv.pdf');
    await user.click(screen.getByRole('button', { name: 'Submit application' }));

    const notice = await screen.findByText(APPLICATION_SUBMITTED_NOTICE);
    expect(backend.requestsTo(`POST /api/jobs/${String(job.id)}/applications`)[0]?.body).toEqual({
      cover_letter: SAMPLE_COVER_LETTER,
      resume_url: 'https://example.com/ada-cv.pdf',
    });
    // The form is gone; focus moves to the confirmation, so that it is read out.
    expect(notice.closest('[tabindex="-1"]')).toHaveFocus();
    const summary = screen.getByRole('region', { name: 'Your application' });
    expect(summary).toHaveTextContent('AppliedDec 10, 2026');
    expect(summary).toHaveTextContent('Application status: Submitted');
    expect(summary).toHaveTextContent('Waiting for the employer to review your application.');
    expect(within(summary).getByRole('link', { name: 'View my applications' })).toHaveAttribute(
      'href',
      '/applications',
    );
    expect(screen.queryByRole('textbox', { name: 'Cover letter' })).not.toBeInTheDocument();

    await expectNoAccessibilityViolations();
  });

  it('applies without a résumé link and shows the character count', async () => {
    const { backend, path } = setUp();
    const { user } = renderRoute(path);
    await findApplyForm();

    expect(applyPanel()).toHaveTextContent('0 / 1,000 characters');
    await user.click(coverLetterField());
    await user.paste(SAMPLE_COVER_LETTER);
    expect(applyPanel()).toHaveTextContent(
      `${String(Array.from(SAMPLE_COVER_LETTER).length)} / 1,000 characters`,
    );
    await user.click(screen.getByRole('button', { name: 'Submit application' }));

    expect(await screen.findByText(APPLICATION_SUBMITTED_NOTICE)).toBeInTheDocument();
    expect(backend.requests.find(({ method }) => method === 'POST')?.body).toEqual({
      cover_letter: SAMPLE_COVER_LETTER,
      resume_url: null,
    });
  });

  it('checks the form before sending it', async () => {
    const { backend, path } = setUp();
    const { user } = renderRoute(path);
    await findApplyForm();

    await user.click(screen.getByRole('button', { name: 'Submit application' }));

    expect(coverLetterField()).toHaveAccessibleDescription(containing('Write a cover letter.'));
    expect(coverLetterField()).toHaveAttribute('aria-invalid', 'true');
    expect(coverLetterField()).toHaveFocus();

    await user.type(coverLetterField(), 'Too short');
    await user.type(resumeField(), 'example.com/cv');
    await user.click(screen.getByRole('button', { name: 'Submit application' }));

    expect(coverLetterField()).toHaveAccessibleDescription(
      containing('Cover letter must be at least 20 characters.'),
    );
    expect(resumeField()).toHaveAccessibleDescription(containing(INVALID_RESUME_URL_MESSAGE));
    expect(backend.requests.filter(({ method }) => method === 'POST')).toHaveLength(0);
    await expectNoAccessibilityViolations();
  });

  it('shows the validation errors of the server on the fields', async () => {
    const { backend, job, path } = setUp();
    backend.respondWith(`POST /api/jobs/${String(job.id)}/applications`, () =>
      validationErrorResponse('resume_url', INVALID_RESUME_URL_DETAIL),
    );
    const { user } = renderRoute(path);
    await findApplyForm();

    await user.click(coverLetterField());
    await user.paste(SAMPLE_COVER_LETTER);
    await user.type(resumeField(), 'https://example.com/cv');
    await user.click(screen.getByRole('button', { name: 'Submit application' }));

    await waitFor(() => {
      expect(resumeField()).toHaveAccessibleDescription(containing(INVALID_RESUME_URL_DETAIL));
    });
    expect(resumeField()).toHaveFocus();
  });

  it('explains that a job closed in the meantime no longer accepts applications', async () => {
    const { job, path } = setUp();
    const { user } = renderRoute(path);
    await findApplyForm();
    job.status = 'Closed';

    await user.click(coverLetterField());
    await user.paste(SAMPLE_COVER_LETTER);
    await user.click(screen.getByRole('button', { name: 'Submit application' }));

    expect(await within(applyPanel()).findByRole('alert')).toHaveTextContent(JOB_CLOSED_DETAIL);
    expect(within(applyPanel()).getByRole('alert')).toHaveFocus();
    // What the candidate wrote is kept.
    expect(coverLetterField()).toHaveValue(SAMPLE_COVER_LETTER);
  });

  it('shows an existing application instead of the form', async () => {
    const { backend, candidate, job, path } = setUp();
    backend.addApplication(job, candidate, { status: 'Reviewed' });
    renderRoute(path);

    const summary = await screen.findByRole('region', { name: 'Your application' });

    expect(summary).toHaveTextContent('You have already applied for this job.');
    expect(summary).toHaveTextContent('Application status: Reviewed');
    expect(summary).toHaveTextContent('The employer has reviewed your application.');
    expect(screen.queryByRole('button', { name: 'Submit application' })).not.toBeInTheDocument();
    const [request] = backend.requestsTo('GET /api/me/applications');
    expect(request?.query.get('job_id')).toBe(String(job.id));
  });

  it('offers to try again when the existing application cannot be checked', async () => {
    const { backend, path } = setUp();
    let available = false;
    backend.respondWith('GET /api/me/applications', () =>
      available
        ? jsonResponse(200, { items: [], page: 1, page_size: 10, total: 0 })
        : jsonResponse(503, { detail: 'The service is temporarily unavailable.' }),
    );
    const { user } = renderRoute(path);

    const alert = await within(
      await screen.findByRole('region', { name: 'Apply for this job' }),
    ).findByRole('alert');
    expect(alert).toHaveTextContent('JobBoard is temporarily unavailable.');
    available = true;
    await user.click(within(alert).getByRole('button', { name: 'Try again' }));

    expect(
      await within(applyPanel()).findByRole('button', { name: 'Submit application' }),
    ).toBeInTheDocument();
  });

  it('asks guests to log in and brings them back to the job', async () => {
    const { path } = setUp('guest');
    const { router, user } = renderRoute(path);

    await screen.findByRole('heading', { level: 1, name: 'Backend Developer' });
    expect(applyPanel()).toHaveTextContent('Log in with a candidate account to apply.');
    expect(within(applyPanel()).getByRole('link', { name: 'Create an account' })).toHaveAttribute(
      'href',
      '/register',
    );
    await expectNoAccessibilityViolations();

    await user.click(within(applyPanel()).getByRole('link', { name: 'Log in to apply' }));
    await user.type(
      await screen.findByRole('textbox', { name: 'Email address' }),
      'ada@example.com',
    );
    await user.type(screen.getByLabelText('Password'), DEFAULT_PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    expect(await findApplyForm()).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(path);
  });

  it('tells other employers that only candidates apply', async () => {
    const { backend, path } = setUp('employer');
    renderRoute(path);

    const note = await screen.findByRole('region', { name: 'Applications' });

    expect(note).toHaveTextContent('Only candidate accounts can apply for jobs.');
    expect(screen.queryByRole('textbox', { name: 'Cover letter' })).not.toBeInTheDocument();
    expect(backend.requestsTo('GET /api/me/applications')).toHaveLength(0);
  });

  it('offers the owner the applicants list instead', async () => {
    const { job, path } = setUp('owner');
    renderRoute(path);

    await screen.findByRole('heading', { level: 1, name: 'Backend Developer' });

    expect(screen.getByRole('link', { name: 'View applicants' })).toHaveAttribute(
      'href',
      `/employer/jobs/${String(job.id)}/applications`,
    );
    expect(screen.queryByRole('region', { name: 'Apply for this job' })).not.toBeInTheDocument();
  });
});
