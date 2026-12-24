import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { CANDIDATE, EMPLOYER, storeSession, storedSession } from '../test/authFixtures';
import { callsTo, jsonBody, jsonResponse, mockApi } from '../test/fetchMocks';
import { type ApiJob, apiJob, apiJobs, jobPage, pageOf } from '../test/jobFixtures';
import { renderRoute } from '../test/renderRoute';

const signedIn = () => jsonResponse(200, EMPLOYER);
const PUBLISHED = apiJob({ id: 7, title: 'Backend Engineer' });
const CLOSED = apiJob({
  id: 3,
  title: 'Data Analyst',
  status: 'Closed',
  updated_at: '2026-06-01T12:00:00+00:00',
});

/** Answers `PATCH /api/jobs/{id}` by applying the requested status to `job`. */
function patchStatus(job: ApiJob) {
  return ({ body }: { body: unknown }) =>
    jsonResponse(200, { ...job, ...(body as Partial<ApiJob>) });
}

function card(title: string): HTMLElement {
  return screen.getByRole('article', { name: title });
}

describe('employer job dashboard', () => {
  it('sends guests to sign in first', async () => {
    mockApi({});
    const { router } = renderRoute('/employer/jobs');

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
  });

  it('is not available to candidates', async () => {
    storeSession(CANDIDATE);
    const fetchMock = mockApi({ 'GET /api/auth/me': () => jsonResponse(200, CANDIDATE) });
    renderRoute('/employer/jobs');

    expect(
      screen.getByRole('heading', { level: 1, name: 'This page isn’t available to your account' }),
    ).toBeInTheDocument();
    // Once the session check has finished, the jobs were still never requested.
    await waitFor(() => {
      expect(callsTo(fetchMock, 'GET /api/auth/me')).toHaveLength(1);
    });
    expect(callsTo(fetchMock, 'GET /api/employer/jobs')).toHaveLength(0);
  });

  it('lists the employer’s published and closed jobs', async () => {
    storeSession(EMPLOYER, { accessToken: 'employer-token' });
    const fetchMock = mockApi({
      'GET /api/auth/me': signedIn,
      'GET /api/employer/jobs': pageOf([PUBLISHED, CLOSED]),
    });
    renderRoute('/employer/jobs');

    expect(await screen.findByText('2 job postings.')).toBeInTheDocument();
    expect(within(card('Backend Engineer')).getByText('Published')).toBeInTheDocument();
    expect(within(card('Data Analyst')).getByText('Closed')).toBeInTheDocument();
    expect(within(card('Data Analyst')).getByText(/^Updated/)).toBeInTheDocument();
    expect(within(card('Backend Engineer')).queryByText(/^Updated/)).not.toBeInTheDocument();
    expect(
      within(card('Backend Engineer')).getByRole('link', { name: 'Edit Backend Engineer' }),
    ).toHaveAttribute('href', '/employer/jobs/7/edit');
    expect(
      within(card('Data Analyst')).getByRole('link', { name: 'Applicants for Data Analyst' }),
    ).toHaveAttribute('href', '/employer/jobs/3/applications');
    expect(
      within(card('Data Analyst')).getByRole('button', { name: 'Publish again: Data Analyst' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Post a job' })).toHaveAttribute(
      'href',
      '/employer/jobs/new',
    );
    const [request] = callsTo(fetchMock, 'GET /api/employer/jobs');
    expect(new Headers(request?.headers).get('Authorization')).toBe('Bearer employer-token');
    await waitFor(() => {
      expect(document.title).toBe('Your job postings · JobBoard');
    });
  });

  it('closes a job after confirmation', async () => {
    storeSession(EMPLOYER);
    const fetchMock = mockApi({
      'GET /api/auth/me': signedIn,
      'GET /api/employer/jobs': pageOf([PUBLISHED]),
      'PATCH /api/jobs/7': patchStatus(PUBLISHED),
    });
    const user = userEvent.setup();
    renderRoute('/employer/jobs');
    const closeButton = await screen.findByRole('button', { name: 'Close job: Backend Engineer' });

    await user.click(closeButton);

    const confirmation = screen.getByRole('group', { name: /Close this job\?/ });
    expect(closeButton).toHaveAttribute('aria-expanded', 'true');
    expect(within(confirmation).getByRole('button', { name: 'Yes, close job' })).toHaveFocus();
    expect(confirmation).toHaveTextContent('Existing applications are kept');
    expect(callsTo(fetchMock, 'PATCH /api/jobs/7')).toHaveLength(0);

    await user.click(within(confirmation).getByRole('button', { name: 'Yes, close job' }));

    const jobCard = card('Backend Engineer');
    expect(
      await within(jobCard).findByText('Job closed. It no longer appears in job search.'),
    ).toBeInTheDocument();
    expect(within(jobCard).getByText('Closed')).toBeInTheDocument();
    expect(
      within(jobCard).getByRole('button', { name: 'Publish again: Backend Engineer' }),
    ).toHaveFocus();
    expect(screen.queryByRole('group', { name: /Close this job\?/ })).not.toBeInTheDocument();
    expect(jsonBody(callsTo(fetchMock, 'PATCH /api/jobs/7')[0])).toEqual({ status: 'Closed' });
  });

  it('keeps the job open when closing is cancelled', async () => {
    storeSession(EMPLOYER);
    const fetchMock = mockApi({
      'GET /api/auth/me': signedIn,
      'GET /api/employer/jobs': pageOf([PUBLISHED]),
    });
    const user = userEvent.setup();
    renderRoute('/employer/jobs');
    const closeButton = await screen.findByRole('button', { name: 'Close job: Backend Engineer' });

    await user.click(closeButton);
    await user.click(screen.getByRole('button', { name: 'Keep it open' }));

    expect(screen.queryByRole('group', { name: /Close this job\?/ })).not.toBeInTheDocument();
    expect(closeButton).toHaveFocus();
    expect(closeButton).toHaveAttribute('aria-expanded', 'false');
    expect(callsTo(fetchMock, 'PATCH /api/jobs/7')).toHaveLength(0);
  });

  it('publishes a closed job again', async () => {
    storeSession(EMPLOYER);
    const fetchMock = mockApi({
      'GET /api/auth/me': signedIn,
      'GET /api/employer/jobs': pageOf([CLOSED]),
      'PATCH /api/jobs/3': patchStatus(CLOSED),
    });
    const user = userEvent.setup();
    renderRoute('/employer/jobs');

    await user.click(await screen.findByRole('button', { name: 'Publish again: Data Analyst' }));

    expect(
      await screen.findByText('Job published again. It appears in job search.'),
    ).toBeInTheDocument();
    expect(within(card('Data Analyst')).getByText('Published')).toBeInTheDocument();
    expect(jsonBody(callsTo(fetchMock, 'PATCH /api/jobs/3')[0])).toEqual({ status: 'Published' });
  });

  it('explains a failed status change and keeps the job unchanged', async () => {
    storeSession(EMPLOYER);
    mockApi({
      'GET /api/auth/me': signedIn,
      'GET /api/employer/jobs': pageOf([PUBLISHED]),
      'PATCH /api/jobs/7': () =>
        jsonResponse(403, { detail: 'You can only change your own job postings.' }),
    });
    const user = userEvent.setup();
    renderRoute('/employer/jobs');

    await user.click(await screen.findByRole('button', { name: 'Close job: Backend Engineer' }));
    await user.click(screen.getByRole('button', { name: 'Yes, close job' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'You can only change your own job postings.',
    );
    expect(within(card('Backend Engineer')).getByText('Published')).toBeInTheDocument();
  });

  it('ends the session when the API rejects the token', async () => {
    storeSession(EMPLOYER);
    mockApi({
      'GET /api/auth/me': signedIn,
      'GET /api/employer/jobs': () => jsonResponse(401, { detail: 'Authentication required.' }),
    });
    const { router } = renderRoute('/employer/jobs');

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
    expect(screen.getByText('Your session has ended')).toBeInTheDocument();
    expect(storedSession()).toBeNull();
  });

  it('pages through many jobs', async () => {
    storeSession(EMPLOYER);
    const fetchMock = mockApi({
      'GET /api/auth/me': signedIn,
      'GET /api/employer/jobs': ({ query }) =>
        query.get('page') === '2'
          ? jsonResponse(200, jobPage(apiJobs(2), { page: 2, total: 12 }))
          : jsonResponse(200, jobPage(apiJobs(10), { total: 12 })),
    });
    const user = userEvent.setup();
    const { router } = renderRoute('/employer/jobs');

    expect(await screen.findByText('Showing 1–10 of 12 job postings.')).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Page 2' }));

    expect(await screen.findByText('Showing 11–12 of 12 job postings.')).toBeInTheDocument();
    expect(router.state.location.search).toBe('?page=2');
    expect(callsTo(fetchMock, 'GET /api/employer/jobs')[1]?.query.get('page')).toBe('2');
    expect(screen.getByRole('heading', { name: 'All postings' })).toHaveFocus();
  });

  it('invites employers without jobs to post one', async () => {
    storeSession(EMPLOYER);
    mockApi({ 'GET /api/auth/me': signedIn, 'GET /api/employer/jobs': pageOf([]) });
    renderRoute('/employer/jobs');

    expect(
      await screen.findByRole('heading', { name: 'You haven’t posted any jobs yet' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Post your first job' })).toHaveAttribute(
      'href',
      '/employer/jobs/new',
    );
  });

  it('offers a retry when the jobs cannot be loaded', async () => {
    storeSession(EMPLOYER);
    let available = false;
    mockApi({
      'GET /api/auth/me': signedIn,
      'GET /api/employer/jobs': () =>
        available ? jsonResponse(200, jobPage([PUBLISHED])) : jsonResponse(503, {}),
    });
    const user = userEvent.setup();
    renderRoute('/employer/jobs');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('We couldn’t load your jobs');
    available = true;
    await user.click(within(alert).getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('1 job posting.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'All postings' })).toHaveFocus();
  });
});
