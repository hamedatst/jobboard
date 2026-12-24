import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { applicationPage, apiApplicant } from '../test/applicationFixtures';
import {
  CANDIDATE,
  EMPLOYER,
  PASSWORD,
  loginResponse,
  storeSession,
  unauthorized,
} from '../test/authFixtures';
import { jsonResponse, mockApi } from '../test/fetchMocks';
import { apiJob, apiJobs, jobPage, pageOf } from '../test/jobFixtures';
import { renderRoute } from '../test/renderRoute';

/*
 * Cross-page navigation behaviour added for UI-05 and UI-07: focus after a page change, ways
 * back that keep the user's place, and page titles while content loads.
 */

const JOB = apiJob({ id: 7, title: 'Backend Engineer' });
const signedInEmployer = () => jsonResponse(200, EMPLOYER);

function main(): HTMLElement {
  return screen.getByRole('main');
}

describe('focus after navigation', () => {
  it('leaves focus alone on the first page', async () => {
    mockApi({ 'GET /api/jobs': pageOf([JOB]) });
    renderRoute('/');

    await screen.findByRole('link', { name: 'Backend Engineer' });
    expect(document.body).toHaveFocus();
  });

  it('moves focus to the main content when another page is shown', async () => {
    mockApi({ 'GET /api/jobs': pageOf([JOB]), 'GET /api/jobs/7': () => jsonResponse(200, JOB) });
    const user = userEvent.setup();
    renderRoute('/');

    await user.click(await screen.findByRole('link', { name: 'Backend Engineer' }));
    await screen.findByRole('heading', { level: 1, name: 'Backend Engineer' });
    expect(main()).toHaveFocus();

    // Header links stay in the document, but focus still follows the new page.
    await user.click(
      within(screen.getByRole('navigation', { name: 'Account' })).getByRole('link', {
        name: 'Sign in',
      }),
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
    expect(main()).toHaveFocus();
  });

  it('leaves focus to the page when only the query string changes', async () => {
    mockApi({
      'GET /api/jobs': ({ query }) => {
        const page = Number(query.get('page') ?? '1');
        return jsonResponse(
          200,
          jobPage(apiJobs(13).slice((page - 1) * 10, page * 10), { page, total: 13 }),
        );
      },
    });
    const user = userEvent.setup();
    renderRoute('/');

    await user.click(await screen.findByRole('link', { name: 'Next page' }));

    expect(await screen.findByText('Showing 11–13 of 13 jobs.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Latest jobs' })).toHaveFocus();
  });
});

describe('session ended on a public page', () => {
  it('brings the user back to the same page after signing in again', async () => {
    storeSession(CANDIDATE, { accessToken: 'rejected-token' });
    mockApi({
      'GET /api/auth/me': unauthorized,
      'GET /api/jobs/7': () => jsonResponse(200, JOB),
      'POST /api/auth/login': () => loginResponse(CANDIDATE),
      'GET /api/me/applications': applicationPage([]),
    });
    const user = userEvent.setup();
    const { router } = renderRoute('/jobs/7');

    await user.click(await screen.findByRole('link', { name: 'Sign in again' }));
    expect(router.state.location.pathname).toBe('/login');

    await user.type(screen.getByLabelText('Email address'), CANDIDATE.email);
    await user.type(screen.getByLabelText('Password'), PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/jobs/7');
    });
    expect(await screen.findByLabelText('Cover letter')).toBeInTheDocument();
  });
});

describe('employer management pages', () => {
  /** The dashboard's second page, holding the job with id 7. */
  function mockDashboard(extra: Parameters<typeof mockApi>[0] = {}) {
    storeSession(EMPLOYER);
    return mockApi({
      'GET /api/auth/me': signedInEmployer,
      'GET /api/employer/jobs': ({ query }) =>
        jsonResponse(
          200,
          jobPage(query.get('page') === '2' ? [JOB] : apiJobs(10), {
            page: Number(query.get('page') ?? '1'),
            total: 11,
          }),
        ),
      'GET /api/jobs/7': () => jsonResponse(200, JOB),
      ...extra,
    });
  }

  it('returns to the same dashboard page after saving a job', async () => {
    mockDashboard({
      'PATCH /api/jobs/7': ({ body }) => jsonResponse(200, { ...JOB, ...(body as object) }),
    });
    const user = userEvent.setup();
    const { router } = renderRoute('/employer/jobs?page=2');

    await user.click(await screen.findByRole('link', { name: 'Edit Backend Engineer' }));
    expect(await screen.findByRole('link', { name: 'Back to your jobs' })).toHaveAttribute(
      'href',
      '/employer/jobs?page=2',
    );
    expect(screen.getByRole('link', { name: 'Cancel' })).toHaveAttribute(
      'href',
      '/employer/jobs?page=2',
    );

    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText('Changes saved')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/employer/jobs');
    expect(router.state.location.search).toBe('?page=2');
  });

  it('leads back from the applicants to the same dashboard page, also after paging', async () => {
    mockDashboard({
      'GET /api/jobs/7/applications': ({ query }) =>
        jsonResponse(200, {
          items: [apiApplicant({ id: query.get('page') === '2' ? 2 : 1 })],
          page: Number(query.get('page') ?? '1'),
          page_size: 1,
          total: 2,
        }),
    });
    const user = userEvent.setup();
    const { router } = renderRoute('/employer/jobs?page=2');

    await user.click(await screen.findByRole('link', { name: 'Applicants for Backend Engineer' }));
    expect(await screen.findByRole('link', { name: 'Back to your jobs' })).toHaveAttribute(
      'href',
      '/employer/jobs?page=2',
    );

    await user.click(await screen.findByRole('link', { name: 'Next page' }));

    await waitFor(() => {
      expect(router.state.location.search).toBe('?page=2');
    });
    expect(await screen.findByText('Showing 2–2 of 2 applicants.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to your jobs' })).toHaveAttribute(
      'href',
      '/employer/jobs?page=2',
    );
  });

  it('opens the management pages from a job page with the same way back', async () => {
    mockDashboard();
    const user = userEvent.setup();
    renderRoute('/employer/jobs?page=2');

    await user.click(await screen.findByRole('link', { name: 'Backend Engineer' }));
    await screen.findByRole('heading', { level: 1, name: 'Backend Engineer' });
    expect(screen.getByRole('link', { name: 'Manage your jobs' })).toHaveAttribute(
      'href',
      '/employer/jobs?page=2',
    );

    await user.click(screen.getByRole('link', { name: 'Edit job' }));

    expect(await screen.findByRole('link', { name: 'Back to your jobs' })).toHaveAttribute(
      'href',
      '/employer/jobs?page=2',
    );
  });

  it('defaults to the first dashboard page when opened directly', async () => {
    mockDashboard();
    renderRoute('/employer/jobs/7/edit');

    expect(await screen.findByRole('link', { name: 'Back to your jobs' })).toHaveAttribute(
      'href',
      '/employer/jobs',
    );
  });
});

describe('page titles', () => {
  it('names the page while a job loads, then after the job', async () => {
    let respond: (response: Response) => void = () => undefined;
    // The job request stays pending until the test answers it.
    vi.stubGlobal(
      'fetch',
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            respond = resolve;
          }),
      ),
    );
    renderRoute('/jobs/7');

    expect(await screen.findByText('Loading job…')).toBeInTheDocument();
    await waitFor(() => {
      expect(document.title).toBe('Loading job · JobBoard');
    });

    respond(jsonResponse(200, JOB));

    await screen.findByRole('heading', { level: 1, name: 'Backend Engineer' });
    await waitFor(() => {
      expect(document.title).toBe('Backend Engineer at Acme Corp · JobBoard');
    });
  });

  it('describes the search in the title of the results page', async () => {
    mockApi({ 'GET /api/jobs': pageOf([JOB], { page: 2, total: 11 }) });
    renderRoute('/?q=engineer&page=2');

    await screen.findByRole('link', { name: 'Backend Engineer' });
    await waitFor(() => {
      expect(document.title).toBe('Search results for “engineer”, page 2 · JobBoard');
    });
  });
});
