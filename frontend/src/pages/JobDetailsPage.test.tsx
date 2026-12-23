import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { CANDIDATE, EMPLOYER, storeSession, storedSession } from '../test/authFixtures';
import { callsTo, jsonResponse, mockApi } from '../test/fetchMocks';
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
