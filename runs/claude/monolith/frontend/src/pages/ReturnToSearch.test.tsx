import { screen, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { CANDIDATE, tokenResponse, userResponse } from '../test/auth';
import { jsonResponse, mockFetchByPath } from '../test/http';
import { jobPageResponse, jobPayload } from '../test/jobs';
import { renderRoute } from '../test/renderRoute';

/*
 * A guest opens a job from page 2 of a filtered search, logs in or registers to apply, and then
 * goes back to the results: the same job (with the application form) and afterwards the same
 * results page and filters must be shown.
 */

const SEARCH = '?q=engineer&location=ferrara&work_mode=Hybrid&employment_type=Full-time&page=2';
const SEARCH_API =
  '/api/jobs?q=engineer&location=ferrara&work_mode=Hybrid&employment_type=Full-time&page=2&page_size=10';
const SELECTED = jobPayload({ id: 11, title: 'Pagination Test' });
const PASSWORD = 'a-good-password';

function applySection() {
  return screen.getByRole('region', { name: 'Apply for this job' });
}

async function registerCandidate(user: UserEvent) {
  await screen.findByRole('heading', { level: 1, name: 'Create your account' });
  await user.click(screen.getByRole('radio', { name: 'Candidate' }));
  await user.type(screen.getByLabelText('Email address'), CANDIDATE.email);
  await user.type(screen.getByLabelText('Password'), PASSWORD);
  await user.click(screen.getByRole('button', { name: 'Create account' }));
}

async function logIn(user: UserEvent) {
  await screen.findByRole('heading', { level: 1, name: 'Log in' });
  await user.type(screen.getByLabelText('Email address'), CANDIDATE.email);
  await user.type(screen.getByLabelText('Password'), PASSWORD);
  await user.click(screen.getByRole('button', { name: 'Log in' }));
}

const ROUTES: [string, (user: UserEvent) => Promise<void>][] = [
  [
    'registering with “Create an account” on the job page',
    async (user) => {
      await user.click(within(applySection()).getByRole('link', { name: 'Create an account' }));
      await registerCandidate(user);
    },
  ],
  [
    'registering from the login page reached with “Log in to apply”',
    async (user) => {
      await user.click(within(applySection()).getByRole('link', { name: 'Log in to apply' }));
      await screen.findByRole('heading', { level: 1, name: 'Log in' });
      await user.click(
        within(screen.getByRole('main')).getByRole('link', { name: 'Create an account' }),
      );
      await registerCandidate(user);
    },
  ],
  [
    'logging in with “Log in to apply”',
    async (user) => {
      await user.click(within(applySection()).getByRole('link', { name: 'Log in to apply' }));
      await logIn(user);
    },
  ],
];

describe('returning to the search after logging in to apply', () => {
  it.each(ROUTES)(
    'keeps the job and then page 2 of the search after %s',
    async (_route, signIn) => {
      mockFetchByPath({
        [SEARCH_API]: [
          jobPageResponse([SELECTED], { page: 2, total: 11 }),
          jobPageResponse([SELECTED], { page: 2, total: 11 }),
        ],
        '/api/jobs/11': [jsonResponse(200, SELECTED), jsonResponse(200, SELECTED)],
        '/api/auth/register': [userResponse(CANDIDATE, 201)],
        '/api/auth/login': [tokenResponse()],
        '/api/auth/me': [userResponse(CANDIDATE)],
      });
      const user = userEvent.setup();
      const { router } = renderRoute(`/jobs${SEARCH}`);
      await user.click(await screen.findByRole('link', { name: 'Pagination Test' }));
      await screen.findByRole('heading', { level: 1, name: 'Pagination Test' });

      await signIn(user);

      expect(await screen.findByRole('textbox', { name: 'Cover letter' })).toBeInTheDocument();
      expect(router.state.location.pathname).toBe('/jobs/11');
      expect(
        screen.getByRole('heading', { level: 1, name: 'Pagination Test' }),
      ).toBeInTheDocument();

      await user.click(screen.getByRole('link', { name: 'Back to jobs' }));

      expect(await screen.findByText('Showing 11–11 of 11 jobs')).toBeInTheDocument();
      expect(router.state.location.pathname).toBe('/jobs');
      expect(router.state.location.search).toBe(SEARCH);
      expect(screen.getByRole('searchbox', { name: 'Job title or company' })).toHaveValue(
        'engineer',
      );
      expect(screen.getByRole('searchbox', { name: 'Location' })).toHaveValue('ferrara');
      expect(screen.getByRole('combobox', { name: 'Work mode' })).toHaveValue('Hybrid');
      expect(screen.getByRole('combobox', { name: 'Employment type' })).toHaveValue('Full-time');
      expect(
        within(screen.getByRole('navigation', { name: 'Search results pages' })).getByText(
          'Page 2 of 2',
        ),
      ).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Pagination Test' })).toBeInTheDocument();
    },
  );
});
