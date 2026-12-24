import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import {
  COVER_LETTER,
  RESUME_URL,
  apiCandidateApplication,
  applicationPage,
  pageBody,
} from '../test/applicationFixtures';
import { CANDIDATE, storeSession, storedSession } from '../test/authFixtures';
import { callsTo, jsonResponse, mockApi } from '../test/fetchMocks';
import { renderRoute } from '../test/renderRoute';
import { formatDate } from '../utils/dateFormat';

const signedIn = () => jsonResponse(200, CANDIDATE);
const REVIEWED = apiCandidateApplication({
  id: 32,
  job_id: 8,
  job_title: 'Frontend Developer',
  company_name: 'Globex',
  status: 'Reviewed',
  resume_url: null,
  created_at: '2026-05-08T09:00:00+00:00',
  updated_at: '2026-05-09T15:30:00+00:00',
});
const CLOSED_JOB = apiCandidateApplication({
  id: 31,
  job_title: 'Data Analyst',
  status: 'Rejected',
  job_status: 'Closed',
});

function card(title: string): HTMLElement {
  return screen.getByRole('article', { name: title });
}

describe('candidate applications dashboard', () => {
  it('lists the candidate’s applications with job, date and status', async () => {
    storeSession(CANDIDATE, { accessToken: 'candidate-token' });
    const fetchMock = mockApi({
      'GET /api/auth/me': signedIn,
      'GET /api/me/applications': applicationPage([REVIEWED, CLOSED_JOB]),
    });
    renderRoute('/applications');

    expect(await screen.findByText('2 applications.')).toBeInTheDocument();
    const reviewed = card('Frontend Developer');
    expect(within(reviewed).getByRole('link', { name: 'Frontend Developer' })).toHaveAttribute(
      'href',
      '/jobs/8',
    );
    expect(within(reviewed).getByText('Globex')).toBeInTheDocument();
    expect(within(reviewed).getByText('Reviewed')).toBeInTheDocument();
    expect(within(reviewed).getByText(/^Applied/)).toHaveTextContent(
      formatDate(new Date(REVIEWED.created_at)),
    );
    expect(within(reviewed).getByText(/^Updated/)).toBeInTheDocument();

    // A closed job has no public page, but the application is still shown.
    const closed = card('Data Analyst');
    expect(within(closed).queryByRole('link', { name: 'Data Analyst' })).not.toBeInTheDocument();
    expect(within(closed).getByText('Rejected')).toBeInTheDocument();
    expect(within(closed).getByText(/This job has been closed/)).toBeInTheDocument();
    expect(within(closed).queryByText(/^Updated/)).not.toBeInTheDocument();

    const [request] = callsTo(fetchMock, 'GET /api/me/applications');
    expect(new Headers(request?.headers).get('Authorization')).toBe('Bearer candidate-token');
    await waitFor(() => {
      expect(document.title).toBe('Your applications · JobBoard');
    });
  });

  it('reveals the cover letter and résumé link on request', async () => {
    storeSession(CANDIDATE);
    mockApi({
      'GET /api/auth/me': signedIn,
      'GET /api/me/applications': applicationPage([apiCandidateApplication()]),
    });
    const user = userEvent.setup();
    renderRoute('/applications');

    const application = await screen.findByRole('article', { name: 'Backend Engineer' });
    const toggle = within(application).getByText('Your cover letter and résumé link');
    const letter = within(application).getByText(/I have built recruitment tools/);
    expect(letter).not.toBeVisible();

    await user.click(toggle);

    expect(letter).toBeVisible();
    expect(letter.textContent).toBe(COVER_LETTER);
    const resume = within(application).getByRole('link', {
      name: 'View résumé (opens in a new tab)',
    });
    expect(resume).toHaveAttribute('href', RESUME_URL);
    expect(resume).toHaveAttribute('target', '_blank');
    expect(resume).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('links back from the job page to the dashboard', async () => {
    storeSession(CANDIDATE);
    mockApi({
      'GET /api/auth/me': signedIn,
      'GET /api/me/applications': applicationPage([REVIEWED]),
      'GET /api/jobs/8': () =>
        jsonResponse(200, {
          id: 8,
          employer_id: 2,
          title: 'Frontend Developer',
          company_name: 'Globex',
          description: 'Build accessible interfaces for our recruitment platform.',
          location: 'Remote',
          work_mode: 'Remote',
          employment_type: 'Full-time',
          status: 'Published',
          created_at: '2026-05-01T09:00:00+00:00',
          updated_at: '2026-05-01T09:00:00+00:00',
        }),
    });
    const user = userEvent.setup();
    renderRoute('/applications?page=1');

    await user.click(await screen.findByRole('link', { name: 'Frontend Developer' }));

    expect(await screen.findByRole('link', { name: 'Back to your applications' })).toHaveAttribute(
      'href',
      '/applications?page=1',
    );
  });

  it('invites candidates without applications to find a job', async () => {
    storeSession(CANDIDATE);
    mockApi({ 'GET /api/auth/me': signedIn, 'GET /api/me/applications': applicationPage([]) });
    renderRoute('/applications');

    expect(
      await screen.findByRole('heading', { name: 'You haven’t applied for any jobs yet' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Browse jobs' })).toHaveAttribute('href', '/');
  });

  it('pages through many applications and keeps focus on the list', async () => {
    storeSession(CANDIDATE);
    const fetchMock = mockApi({
      'GET /api/auth/me': signedIn,
      'GET /api/me/applications': ({ query }) =>
        jsonResponse(
          200,
          query.get('page') === '2'
            ? pageBody([apiCandidateApplication({ id: 1, job_title: 'Oldest job' })], {
                page: 2,
                total: 11,
              })
            : pageBody(
                Array.from({ length: 10 }, (_, index) =>
                  apiCandidateApplication({ id: 100 - index, job_title: `Job ${index + 1}` }),
                ),
                { total: 11 },
              ),
        ),
    });
    const user = userEvent.setup();
    const { router } = renderRoute('/applications');

    expect(await screen.findByText('Showing 1–10 of 11 applications.')).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Next page' }));

    expect(await screen.findByRole('article', { name: 'Oldest job' })).toBeInTheDocument();
    expect(router.state.location.search).toBe('?page=2');
    expect(screen.getByRole('heading', { name: 'All applications' })).toHaveFocus();
    expect(callsTo(fetchMock, 'GET /api/me/applications').at(-1)?.query.get('page')).toBe('2');
  });

  it('offers a retry when the applications cannot be loaded', async () => {
    storeSession(CANDIDATE);
    let available = false;
    mockApi({
      'GET /api/auth/me': signedIn,
      'GET /api/me/applications': () =>
        available
          ? jsonResponse(200, pageBody([]))
          : jsonResponse(503, { detail: 'The service is temporarily unavailable.' }),
    });
    const user = userEvent.setup();
    renderRoute('/applications');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('We couldn’t load your applications');
    available = true;
    await user.click(within(alert).getByRole('button', { name: 'Try again' }));

    expect(
      await screen.findByRole('heading', { name: 'You haven’t applied for any jobs yet' }),
    ).toBeInTheDocument();
  });

  it('ends the session when the API rejects the token', async () => {
    storeSession(CANDIDATE);
    mockApi({
      'GET /api/auth/me': signedIn,
      'GET /api/me/applications': () => jsonResponse(401, { detail: 'expired' }),
    });
    const { router } = renderRoute('/applications');

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login');
    });
    expect(storedSession()).toBeNull();
  });
});
