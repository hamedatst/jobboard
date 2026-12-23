import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import {
  apiCandidateApplication,
  apiApplication,
  applicationPage,
} from '../test/applicationFixtures';
import { CANDIDATE, EMPLOYER, storeSession, storedSession } from '../test/authFixtures';
import { callsTo, jsonBody, jsonResponse, mockApi } from '../test/fetchMocks';
import { DESCRIPTION, apiJob, notFound } from '../test/jobFixtures';
import { renderRoute } from '../test/renderRoute';
import { formatDate } from '../utils/formatTime';

const OTHER_EMPLOYER = { id: 5, email: 'linus@example.com', role: 'Employer' } as const;

describe('job details page', () => {
  it('shows the complete job description and its details to guests', async () => {
    const fetchMock = mockApi({ 'GET /api/jobs/7': () => jsonResponse(200, apiJob()) });
    renderRoute('/jobs/7');

    expect(screen.getByRole('status')).toHaveTextContent('Loading job…');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Backend Engineer' }),
    ).toBeInTheDocument();
    const description = screen.getByRole('region', { name: 'About the role' });
    expect(within(description).getByText(/Build and operate/).textContent).toBe(DESCRIPTION);

    const overview = screen.getByRole('region', { name: 'Overview' });
    const terms = within(overview)
      .getAllByRole('term')
      .map((term) => [term.textContent, term.nextElementSibling?.textContent]);
    expect(terms).toEqual([
      ['Company', 'Acme Corp'],
      ['Location', 'Berlin, Germany'],
      ['Work mode', 'Hybrid'],
      ['Employment type', 'Full-time'],
      ['Posted', formatDate(new Date(apiJob().created_at))],
    ]);
    expect(screen.queryByRole('link', { name: 'Edit job' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Browse all jobs' })).toHaveAttribute('href', '/');
    await waitFor(() => {
      expect(document.title).toBe('Backend Engineer at Acme Corp · JobBoard');
    });
    const [request] = callsTo(fetchMock, 'GET /api/jobs/7');
    expect(new Headers(request?.headers).has('Authorization')).toBe(false);
  });

  it('tells visitors when a job is closed or does not exist', async () => {
    mockApi({ 'GET /api/jobs/7': notFound });
    renderRoute('/jobs/7');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'This job isn’t available' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Browse jobs' })).toHaveAttribute('href', '/');
  });

  it('does not request malformed job ids', async () => {
    const fetchMock = mockApi({});
    renderRoute('/jobs/not-a-number');

    expect(
      screen.getByRole('heading', { level: 1, name: 'This job isn’t available' }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(document.title).toBe('Job not available · JobBoard');
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('offers a retry when the job cannot be loaded', async () => {
    let available = false;
    mockApi({
      'GET /api/jobs/7': () =>
        available ? jsonResponse(200, apiJob()) : jsonResponse(500, { detail: 'boom' }),
    });
    const user = userEvent.setup();
    renderRoute('/jobs/7');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'We couldn’t load this job' }),
    ).toBeInTheDocument();
    available = true;
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Backend Engineer' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveFocus();
  });

  it('lets the owning employer manage the job, including a closed one', async () => {
    storeSession(EMPLOYER, { accessToken: 'employer-token' });
    const fetchMock = mockApi({
      'GET /api/auth/me': () => jsonResponse(200, EMPLOYER),
      'GET /api/jobs/7': () => jsonResponse(200, apiJob({ status: 'Closed' })),
    });
    renderRoute('/jobs/7');

    expect(await screen.findByText('This job is closed')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Edit job' })).toHaveAttribute(
      'href',
      '/employer/jobs/7/edit',
    );
    expect(screen.getByRole('link', { name: 'Manage your jobs' })).toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'Overview' })).getByText('Closed'),
    ).toBeVisible();
    const [request] = callsTo(fetchMock, 'GET /api/jobs/7');
    expect(new Headers(request?.headers).get('Authorization')).toBe('Bearer employer-token');
  });

  it.each([
    ['a candidate', CANDIDATE],
    ['another employer', OTHER_EMPLOYER],
  ])('offers no management actions to %s', async (_, account) => {
    storeSession(account);
    mockApi({
      'GET /api/auth/me': () => jsonResponse(200, account),
      'GET /api/jobs/7': () => jsonResponse(200, apiJob()),
      'GET /api/me/applications': applicationPage([]),
    });
    renderRoute('/jobs/7');

    await screen.findByRole('heading', { level: 1, name: 'Backend Engineer' });

    expect(screen.queryByRole('link', { name: 'Edit job' })).not.toBeInTheDocument();
    expect(screen.queryByText('Status')).not.toBeInTheDocument();
  });

  it('ends a rejected session and shows the job anonymously', async () => {
    storeSession(CANDIDATE, { accessToken: 'revoked-token' });
    const fetchMock = mockApi({
      'GET /api/auth/me': () => jsonResponse(200, CANDIDATE),
      'GET /api/jobs/7': ({ headers }) =>
        headers.has('Authorization')
          ? jsonResponse(401, { detail: 'Authentication required.' })
          : jsonResponse(200, apiJob()),
    });
    renderRoute('/jobs/7');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Backend Engineer' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Your session has ended')).toBeInTheDocument();
    expect(storedSession()).toBeNull();
    expect(callsTo(fetchMock, 'GET /api/jobs/7')).toHaveLength(2);
  });
});

describe('applying from the job details page', () => {
  const LETTER = 'I have built hiring tools for years and would love to help.';

  function signInAsCandidate(routes: Parameters<typeof mockApi>[0] = {}) {
    storeSession(CANDIDATE, { accessToken: 'candidate-token' });
    return mockApi({
      'GET /api/auth/me': () => jsonResponse(200, CANDIDATE),
      'GET /api/jobs/7': () => jsonResponse(200, apiJob()),
      'GET /api/me/applications': applicationPage([]),
      ...routes,
    });
  }

  it('invites guests to sign in and brings them back afterwards', async () => {
    mockApi({ 'GET /api/jobs/7': () => jsonResponse(200, apiJob()) });
    const user = userEvent.setup();
    const { router } = renderRoute('/jobs/7');

    const panel = await screen.findByRole('region', { name: 'Apply for this job' });
    expect(within(panel).getByRole('link', { name: 'Create an account' })).toHaveAttribute(
      'href',
      '/register',
    );
    await user.click(within(panel).getByRole('link', { name: 'Sign in to apply' }));

    expect(router.state.location.pathname).toBe('/login');
    expect(router.state.location.state).toEqual({ from: '/jobs/7' });
  });

  it('explains to other employers that only candidates can apply', async () => {
    const otherEmployer = { id: 5, email: 'linus@example.com', role: 'Employer' } as const;
    storeSession(otherEmployer);
    const fetchMock = mockApi({
      'GET /api/auth/me': () => jsonResponse(200, otherEmployer),
      'GET /api/jobs/7': () => jsonResponse(200, apiJob()),
    });
    renderRoute('/jobs/7');

    const panel = await screen.findByRole('region', { name: 'Apply for this job' });
    expect(panel).toHaveTextContent('Only candidate accounts can apply for jobs.');
    expect(within(panel).queryByRole('textbox')).not.toBeInTheDocument();
    expect(callsTo(fetchMock, 'GET /api/me/applications')).toHaveLength(0);
  });

  it('links the owning employer to the applicants instead', async () => {
    storeSession(EMPLOYER);
    mockApi({
      'GET /api/auth/me': () => jsonResponse(200, EMPLOYER),
      'GET /api/jobs/7': () => jsonResponse(200, apiJob()),
    });
    renderRoute('/jobs/7');

    expect(await screen.findByRole('link', { name: 'View applicants' })).toHaveAttribute(
      'href',
      '/employer/jobs/7/applications',
    );
    expect(screen.queryByRole('region', { name: 'Apply for this job' })).not.toBeInTheDocument();
  });

  it('validates the application in the browser before sending it', async () => {
    const fetchMock = signInAsCandidate();
    const user = userEvent.setup();
    renderRoute('/jobs/7');

    await user.click(await screen.findByRole('button', { name: 'Submit application' }));

    const coverLetter = screen.getByRole('textbox', { name: 'Cover letter' });
    expect(coverLetter).toHaveFocus();
    expect(coverLetter).toHaveAccessibleDescription(/Write a cover letter\./);
    await user.type(coverLetter, 'Too short');
    expect(coverLetter).toHaveAccessibleDescription(/Use 20 to 1,000 characters/);

    await user.clear(coverLetter);
    await user.type(coverLetter, LETTER);
    const resumeUrl = screen.getByRole('textbox', { name: 'Résumé link (optional)' });
    await user.type(resumeUrl, 'example.com/cv.pdf');
    await user.click(screen.getByRole('button', { name: 'Submit application' }));

    expect(resumeUrl).toHaveFocus();
    expect(resumeUrl).toHaveAccessibleDescription(/complete web address/);
    expect(callsTo(fetchMock, 'POST /api/jobs/7/applications')).toHaveLength(0);
  });

  it('submits an application and shows its status', async () => {
    const fetchMock = signInAsCandidate({
      'POST /api/jobs/7/applications': () => jsonResponse(201, apiApplication()),
    });
    const user = userEvent.setup();
    renderRoute('/jobs/7');

    const panel = await screen.findByRole('region', { name: 'Apply for this job' });
    const coverLetter = await within(panel).findByRole('textbox', { name: 'Cover letter' });
    expect(callsTo(fetchMock, 'GET /api/me/applications')[0]?.query.get('job_id')).toBe('7');
    await user.type(coverLetter, `  ${LETTER} `);
    await user.type(
      within(panel).getByRole('textbox', { name: 'Résumé link (optional)' }),
      ' https://example.com/cv/ada.pdf',
    );
    await user.click(within(panel).getByRole('button', { name: 'Submit application' }));

    expect(await screen.findByRole('heading', { name: 'Your application' })).toHaveFocus();
    const applied = screen.getByRole('region', { name: 'Your application' });
    expect(within(applied).getByText('Application submitted')).toBeInTheDocument();
    expect(within(applied).getByText('Submitted', { selector: 'span' })).toBeInTheDocument();
    expect(within(applied).getByRole('link', { name: 'View your applications' })).toHaveAttribute(
      'href',
      '/applications',
    );
    const [request] = callsTo(fetchMock, 'POST /api/jobs/7/applications');
    expect(jsonBody(request)).toEqual({
      cover_letter: LETTER,
      resume_url: 'https://example.com/cv/ada.pdf',
    });
    expect(new Headers(request?.headers).get('Authorization')).toBe('Bearer candidate-token');
  });

  it('shows an existing application instead of the form', async () => {
    signInAsCandidate({
      'GET /api/me/applications': applicationPage([
        apiCandidateApplication({ status: 'Reviewed' }),
      ]),
    });
    renderRoute('/jobs/7');

    const panel = await screen.findByRole('region', { name: 'Your application' });
    const terms = within(panel)
      .getAllByRole('term')
      .map((term) => [term.textContent, term.nextElementSibling?.textContent]);
    expect(terms).toEqual([
      ['Submitted', formatDate(new Date(apiApplication().created_at))],
      ['Status', 'Reviewed'],
    ]);
    expect(within(panel).queryByRole('textbox')).not.toBeInTheDocument();
  });

  it.each([
    ['duplicate_application', 'Your application', 'You’ve already applied for this job'],
    ['job_closed', 'Apply for this job', 'This job is no longer accepting applications'],
  ])('explains a %s conflict', async (code, heading, message) => {
    signInAsCandidate({
      'POST /api/jobs/7/applications': () => jsonResponse(409, { detail: 'Conflict', code }),
    });
    const user = userEvent.setup();
    renderRoute('/jobs/7');

    await user.type(await screen.findByRole('textbox', { name: 'Cover letter' }), LETTER);
    await user.click(screen.getByRole('button', { name: 'Submit application' }));

    expect(await screen.findByRole('heading', { name: heading })).toHaveFocus();
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Cover letter' })).not.toBeInTheDocument();
  });

  it('shows the fields the API rejects', async () => {
    signInAsCandidate({
      'POST /api/jobs/7/applications': () =>
        jsonResponse(422, {
          detail: [{ loc: ['body', 'resume_url'], msg: 'invalid', type: 'value_error' }],
        }),
    });
    const user = userEvent.setup();
    renderRoute('/jobs/7');

    await user.type(await screen.findByRole('textbox', { name: 'Cover letter' }), LETTER);
    await user.type(
      screen.getByRole('textbox', { name: 'Résumé link (optional)' }),
      'https://example.com/cv',
    );
    await user.click(screen.getByRole('button', { name: 'Submit application' }));

    const resumeUrl = screen.getByRole('textbox', { name: 'Résumé link (optional)' });
    await waitFor(() => {
      expect(resumeUrl).toHaveFocus();
    });
    expect(resumeUrl).toHaveAccessibleDescription(/complete web address/);
    expect(screen.getByRole('alert')).toHaveTextContent('Some details are missing or invalid');
  });

  it('offers a retry when it cannot check for an existing application', async () => {
    let available = false;
    signInAsCandidate({
      'GET /api/me/applications': () =>
        available
          ? jsonResponse(200, { items: [], page: 1, page_size: 10, total: 0 })
          : jsonResponse(500, null),
    });
    const user = userEvent.setup();
    renderRoute('/jobs/7');

    expect(await screen.findByText('We couldn’t check whether you’ve applied')).toBeVisible();
    available = true;
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('textbox', { name: 'Cover letter' })).toBeInTheDocument();
  });

  it('ends the session when the API rejects the token during submission', async () => {
    signInAsCandidate({
      'POST /api/jobs/7/applications': () => jsonResponse(401, { detail: 'expired' }),
    });
    const user = userEvent.setup();
    renderRoute('/jobs/7');

    await user.type(await screen.findByRole('textbox', { name: 'Cover letter' }), LETTER);
    await user.click(screen.getByRole('button', { name: 'Submit application' }));

    expect(await screen.findByRole('link', { name: 'Sign in to apply' })).toBeInTheDocument();
    expect(screen.getByText('Your session has ended')).toBeInTheDocument();
    expect(storedSession()).toBeNull();
  });
});
