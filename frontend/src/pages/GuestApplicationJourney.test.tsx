import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { applicationPage } from '../test/applicationFixtures';
import { CANDIDATE, PASSWORD, loginResponse } from '../test/authFixtures';
import { type ApiHandler, callsTo, jsonResponse, mockApi } from '../test/fetchMocks';
import { apiJob, apiJobs, jobPage } from '../test/jobFixtures';
import { renderRoute } from '../test/renderRoute';

/*
 * A guest finds a job through a filtered search, signs in or creates an account to apply, and
 * comes back to the same job and, from there, to the same results page and filters (SRS
 * evaluation scenario; criterion M5-04).
 */

const SEARCH = '?q=engineer&location=Berlin&work_mode=Hybrid&employment_type=Full-time&page=2';
const CRITERIA = {
  q: 'engineer',
  location: 'Berlin',
  work_mode: 'Hybrid',
  employment_type: 'Full-time',
};
const JOB = apiJob({ id: 3, title: 'Job number 3' });

/** Two pages of matching jobs; the second one holds jobs 3 to 1. */
const searchResults: ApiHandler = ({ query }) => {
  const page = Number(query.get('page') ?? '1');
  const items = apiJobs(13).slice((page - 1) * 10, page * 10);
  return jsonResponse(200, jobPage(items, { page, total: 13 }));
};

function mockPlatform() {
  return mockApi({
    'GET /api/jobs': searchResults,
    'GET /api/jobs/3': () => jsonResponse(200, JOB),
    'POST /api/auth/register': () => jsonResponse(201, CANDIDATE),
    'POST /api/auth/login': () => loginResponse(CANDIDATE),
    'GET /api/auth/me': () => jsonResponse(200, CANDIDATE),
    'GET /api/me/applications': applicationPage([]),
  });
}

async function openJobFromThe2ndResultsPage(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('link', { name: 'Job number 3' }));
  return screen.findByRole('region', { name: 'Apply for this job' });
}

async function createCandidateAccount(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByLabelText('Email address'), CANDIDATE.email);
  await user.type(screen.getByLabelText('Password'), PASSWORD);
  await user.click(screen.getByRole('radio', { name: 'Candidate' }));
  await user.click(screen.getByRole('button', { name: 'Create account' }));
}

/** Back on the job page, signed in, with the form; its back link leads to the same results. */
async function expectTheJobWithTheFormAndTheWayBack(
  router: ReturnType<typeof renderRoute>['router'],
) {
  await waitFor(() => {
    expect(router.state.location.pathname).toBe('/jobs/3');
  });
  expect(await screen.findByLabelText('Cover letter')).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 1, name: 'Job number 3' })).toBeInTheDocument();
  const back = screen.getByRole('link', { name: 'Back to search results' });
  expect(back).toHaveAttribute('href', `/${SEARCH}`);
  return back;
}

async function expectTheSameResultsPageAndFilters(
  router: ReturnType<typeof renderRoute>['router'],
  fetchMock: ReturnType<typeof mockApi>,
) {
  expect(router.state.location.pathname).toBe('/');
  expect(router.state.location.search).toBe(SEARCH);
  expect(await screen.findByRole('link', { name: 'Job number 3' })).toBeInTheDocument();
  expect(screen.getByRole('searchbox', { name: 'Job title or company' })).toHaveValue('engineer');
  expect(screen.getByRole('searchbox', { name: 'Location' })).toHaveValue('Berlin');
  expect(screen.getByRole('combobox', { name: 'Work mode' })).toHaveValue('Hybrid');
  expect(screen.getByRole('combobox', { name: 'Employment type' })).toHaveValue('Full-time');
  const searches = callsTo(fetchMock, 'GET /api/jobs').map((call) =>
    Object.fromEntries(call.query),
  );
  expect(searches.at(-1)).toEqual({ ...CRITERIA, page: '2' });
}

describe('a guest applying from filtered search results', () => {
  it('signs up from the sign-in page and returns to the job and then the same results', async () => {
    const fetchMock = mockPlatform();
    const user = userEvent.setup();
    const { router } = renderRoute(`/${SEARCH}`);

    const panel = await openJobFromThe2ndResultsPage(user);
    await user.click(within(panel).getByRole('link', { name: 'Sign in to apply' }));
    await user.click(await screen.findByRole('link', { name: 'Create an account' }));
    expect(router.state.location.pathname).toBe('/register');
    await createCandidateAccount(user);

    const back = await expectTheJobWithTheFormAndTheWayBack(router);
    await user.click(back);
    await expectTheSameResultsPageAndFilters(router, fetchMock);
  });

  it('signs up from the job page itself and keeps the way back', async () => {
    const fetchMock = mockPlatform();
    const user = userEvent.setup();
    const { router } = renderRoute(`/${SEARCH}`);

    const panel = await openJobFromThe2ndResultsPage(user);
    await user.click(within(panel).getByRole('link', { name: 'Create an account' }));
    await createCandidateAccount(user);

    await user.click(await expectTheJobWithTheFormAndTheWayBack(router));
    await expectTheSameResultsPageAndFilters(router, fetchMock);
  });

  it('signs in with an existing account and keeps the way back', async () => {
    const fetchMock = mockPlatform();
    const user = userEvent.setup();
    const { router } = renderRoute(`/${SEARCH}`);

    const panel = await openJobFromThe2ndResultsPage(user);
    await user.click(within(panel).getByRole('link', { name: 'Sign in to apply' }));
    await user.type(await screen.findByLabelText('Email address'), CANDIDATE.email);
    await user.type(screen.getByLabelText('Password'), PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await user.click(await expectTheJobWithTheFormAndTheWayBack(router));
    await expectTheSameResultsPageAndFilters(router, fetchMock);
  });
});
