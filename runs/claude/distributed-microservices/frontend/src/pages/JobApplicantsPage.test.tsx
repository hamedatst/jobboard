import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import {
  COVER_LETTER,
  RESUME_URL,
  apiApplicant,
  applicationPage,
  pageBody,
} from '../test/applicationFixtures';
import { EMPLOYER, storeSession, storedSession } from '../test/authFixtures';
import { callsTo, jsonBody, jsonResponse, mockApi } from '../test/fetchMocks';
import { apiJob, notFound } from '../test/jobFixtures';
import { renderRoute } from '../test/renderRoute';

const PATH = '/employer/jobs/7/applications';
const signedIn = () => jsonResponse(200, EMPLOYER);
const job = () => jsonResponse(200, apiJob());
const ADA = apiApplicant({ id: 31 });
const GRACE = apiApplicant({
  id: 32,
  candidate_id: 4,
  candidate_email: 'grace@example.org',
  resume_url: null,
  status: 'Reviewed',
  updated_at: '2026-05-07T08:00:00+00:00',
});

function card(name: string): HTMLElement {
  return screen.getByRole('article', { name });
}

function signInAsEmployer(routes: Parameters<typeof mockApi>[0] = {}) {
  storeSession(EMPLOYER, { accessToken: 'employer-token' });
  return mockApi({
    'GET /api/auth/me': signedIn,
    'GET /api/jobs/7': job,
    'GET /api/jobs/7/applications': applicationPage([ADA, GRACE]),
    ...routes,
  });
}

describe('job applicants page', () => {
  it('shows each applicant’s email, cover letter, résumé link and status', async () => {
    const fetchMock = signInAsEmployer();
    renderRoute(PATH);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Applicants for Backend Engineer' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('2 applicants.')).toBeInTheDocument();

    const ada = card('ada@example.com');
    expect(within(ada).getByRole('link', { name: 'ada@example.com' })).toHaveAttribute(
      'href',
      'mailto:ada@example.com',
    );
    expect(within(ada).getByText(/I have built recruitment tools/).textContent).toBe(COVER_LETTER);
    const resume = within(ada).getByRole('link', {
      name: 'View résumé of ada@example.com (opens in a new tab)',
    });
    expect(resume).toHaveAttribute('href', RESUME_URL);
    expect(resume).toHaveAttribute('rel', 'noopener noreferrer');
    expect(within(ada).getByText('Submitted', { selector: 'span' })).toBeInTheDocument();

    const grace = card('grace@example.org');
    expect(within(grace).getByText('No résumé link was provided.')).toBeInTheDocument();
    expect(within(grace).getByText('Reviewed', { selector: 'span' })).toBeInTheDocument();
    expect(within(grace).getByText(/^Updated/)).toBeInTheDocument();

    expect(screen.getByRole('link', { name: 'Back to your jobs' })).toHaveAttribute(
      'href',
      '/employer/jobs',
    );
    const [request] = callsTo(fetchMock, 'GET /api/jobs/7/applications');
    expect(new Headers(request?.headers).get('Authorization')).toBe('Bearer employer-token');
    await waitFor(() => {
      expect(document.title).toBe('Applicants for Backend Engineer · JobBoard');
    });
  });

  it('explains a missing email while the account is not yet replicated', async () => {
    signInAsEmployer({
      'GET /api/jobs/7/applications': applicationPage([
        apiApplicant({ candidate_id: 9, candidate_email: null }),
      ]),
    });
    renderRoute(PATH);

    const applicant = await screen.findByRole('article', { name: 'Candidate #9' });
    expect(within(applicant).getByText(/email address isn’t available yet/)).toBeInTheDocument();
  });

  it('updates an application status', async () => {
    const fetchMock = signInAsEmployer({
      'PATCH /api/applications/31/status': ({ body }) =>
        jsonResponse(200, {
          ...ADA,
          ...(body as object),
          updated_at: '2026-05-10T09:00:00+00:00',
        }),
    });
    const user = userEvent.setup();
    renderRoute(PATH);

    const ada = await screen.findByRole('article', { name: 'ada@example.com' });
    const status = within(ada).getByRole('combobox', {
      name: 'Application status for ada@example.com',
    });
    expect(status).toHaveValue('Submitted');
    await user.selectOptions(status, 'Reviewed');
    await user.click(within(ada).getByRole('button', { name: 'Save status for ada@example.com' }));

    expect(await within(ada).findByText('Status changed to Reviewed.')).toBeInTheDocument();
    expect(within(ada).getByText('Reviewed', { selector: 'span' })).toBeInTheDocument();
    expect(within(ada).getByText(/^Updated/)).toBeInTheDocument();
    const [request] = callsTo(fetchMock, 'PATCH /api/applications/31/status');
    expect(jsonBody(request)).toEqual({ status: 'Reviewed' });
    expect(new Headers(request?.headers).get('Authorization')).toBe('Bearer employer-token');
  });

  it('does not send a status that has not changed', async () => {
    const fetchMock = signInAsEmployer();
    const user = userEvent.setup();
    renderRoute(PATH);

    const grace = await screen.findByRole('article', { name: 'grace@example.org' });
    await user.click(
      within(grace).getByRole('button', { name: 'Save status for grace@example.org' }),
    );

    expect(within(grace).getByText('The status is already Reviewed.')).toBeInTheDocument();
    expect(callsTo(fetchMock, 'PATCH /api/applications/32/status')).toHaveLength(0);
  });

  it('explains a failed status update and keeps the previous status', async () => {
    signInAsEmployer({
      'PATCH /api/applications/31/status': () =>
        jsonResponse(403, { detail: 'You can only review applications to your own job postings.' }),
    });
    const user = userEvent.setup();
    renderRoute(PATH);

    const ada = await screen.findByRole('article', { name: 'ada@example.com' });
    await user.selectOptions(
      within(ada).getByRole('combobox', { name: 'Application status for ada@example.com' }),
      'Rejected',
    );
    await user.click(within(ada).getByRole('button', { name: 'Save status for ada@example.com' }));

    expect(await within(ada).findByRole('alert')).toHaveTextContent(
      'You can only review applications to your own job postings.',
    );
    expect(within(ada).getByText('Submitted', { selector: 'span' })).toBeInTheDocument();
  });

  it('ends the session when a status update is rejected for an expired token', async () => {
    signInAsEmployer({
      'PATCH /api/applications/31/status': () => jsonResponse(401, { detail: 'expired' }),
    });
    const user = userEvent.setup();
    const { router } = renderRoute(PATH);

    const ada = await screen.findByRole('article', { name: 'ada@example.com' });
    await user.selectOptions(
      within(ada).getByRole('combobox', { name: 'Application status for ada@example.com' }),
      'Reviewed',
    );
    await user.click(within(ada).getByRole('button', { name: 'Save status for ada@example.com' }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login');
    });
    expect(storedSession()).toBeNull();
  });

  it('keeps the applications of a closed job available for review', async () => {
    signInAsEmployer({ 'GET /api/jobs/7': () => jsonResponse(200, apiJob({ status: 'Closed' })) });
    renderRoute(PATH);

    expect(await screen.findByText('This job is closed')).toBeInTheDocument();
    expect(await screen.findByRole('article', { name: 'ada@example.com' })).toBeInTheDocument();
  });

  it('tells the employer when nobody has applied yet', async () => {
    signInAsEmployer({ 'GET /api/jobs/7/applications': applicationPage([]) });
    renderRoute(PATH);

    expect(await screen.findByRole('heading', { name: 'No applications yet' })).toBeInTheDocument();
    expect(screen.getByText('0 applicants.')).toBeInTheDocument();
  });

  it('pages through many applicants', async () => {
    const fetchMock = signInAsEmployer({
      'GET /api/jobs/7/applications': ({ query }) =>
        jsonResponse(
          200,
          query.get('page') === '2'
            ? pageBody([apiApplicant({ id: 1, candidate_email: 'last@example.com' })], {
                page: 2,
                total: 11,
              })
            : pageBody(
                Array.from({ length: 10 }, (_, index) =>
                  apiApplicant({ id: 100 - index, candidate_email: `c${index}@example.com` }),
                ),
                { total: 11 },
              ),
        ),
    });
    const user = userEvent.setup();
    renderRoute(PATH);

    expect(await screen.findByText('Showing 1–10 of 11 applicants.')).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Next page' }));

    expect(await screen.findByRole('article', { name: 'last@example.com' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'All applicants' })).toHaveFocus();
    expect(callsTo(fetchMock, 'GET /api/jobs/7/applications')).toHaveLength(2);
    expect(callsTo(fetchMock, 'GET /api/jobs/7')).toHaveLength(1); // the job is not reloaded
  });

  it('does not show another employer’s applicants', async () => {
    const fetchMock = signInAsEmployer({
      'GET /api/jobs/7': () => jsonResponse(200, apiJob({ employer_id: 99 })),
    });
    renderRoute(PATH);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'You can’t view these applicants' }),
    ).toBeInTheDocument();
    expect(callsTo(fetchMock, 'GET /api/jobs/7/applications')).toHaveLength(0);
  });

  it('reports an unknown job', async () => {
    signInAsEmployer({ 'GET /api/jobs/7': notFound });
    renderRoute(PATH);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'This job isn’t available' }),
    ).toBeInTheDocument();
  });

  it('offers a retry when the applicants cannot be loaded', async () => {
    let available = false;
    signInAsEmployer({
      'GET /api/jobs/7/applications': () =>
        available ? jsonResponse(200, pageBody([ADA])) : jsonResponse(500, null),
    });
    const user = userEvent.setup();
    renderRoute(PATH);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('We couldn’t load the applicants');
    available = true;
    await user.click(within(alert).getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('article', { name: 'ada@example.com' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'All applicants' })).toHaveFocus();
  });
});
