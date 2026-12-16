import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { listResponse } from '../test/applications';
import { expectNoAccessibilityViolations } from '../test/accessibility';
import { CANDIDATE, EMPLOYER, errorResponse, storeSession, userResponse } from '../test/auth';
import { mockFetchByPath } from '../test/http';
import { jobResponse } from '../test/jobs';
import { renderRoute } from '../test/renderRoute';
import { RouteErrorPage } from '../pages/RouteErrorPage';
import type { User } from '../types/auth';

/*
 * Page structure in failure states (UI-06, UI-07): when only part of a page fails to load,
 * the page keeps its single `h1` and title, and the failure is announced with a retry.
 */

function topLevelHeadings(): string[] {
  return screen.getAllByRole('heading', { level: 1 }).map((heading) => heading.textContent);
}

interface FailureCase {
  name: string;
  path: string;
  /** The logged-in user, or `null` for a visitor. */
  user: User | null;
  requests: Record<string, Response[]>;
  /** The page's `h1`, which must stay the only one. */
  title: string;
  /** Level of the failure's heading in the page outline. */
  failureLevel: 2 | 3;
}

const FAILURE_CASES: FailureCase[] = [
  {
    name: 'job listings',
    path: '/jobs',
    user: null,
    requests: { '/api/jobs?page=1&page_size=10': [errorResponse(500)] },
    title: 'Find jobs',
    failureLevel: 3,
  },
  {
    name: 'candidate dashboard',
    path: '/applications',
    user: CANDIDATE,
    requests: { '/api/me/applications?page=1&page_size=10': [errorResponse(500)] },
    title: 'My applications',
    failureLevel: 2,
  },
  {
    name: 'employer dashboard',
    path: '/employer/jobs',
    user: EMPLOYER,
    requests: { '/api/employer/jobs?page=1&page_size=10': [errorResponse(500)] },
    title: 'My jobs',
    failureLevel: 2,
  },
  {
    name: 'applicants list',
    path: '/employer/jobs/1/applications',
    user: EMPLOYER,
    requests: {
      '/api/jobs/1': [jobResponse()],
      '/api/jobs/1/applications?page=1&page_size=10': [errorResponse(500)],
    },
    title: 'Applicants for “Backend Engineer”',
    failureLevel: 2,
  },
];

describe('page structure when content fails to load', () => {
  it.each(FAILURE_CASES)(
    'keeps one h1 on the $name page',
    async ({ path, user, requests, title, failureLevel }) => {
      if (user) {
        storeSession();
      }
      mockFetchByPath({ ...(user ? { '/api/auth/me': [userResponse(user)] } : {}), ...requests });

      renderRoute(path);

      const failure = await screen.findByRole('alert');
      expect(failure).toHaveTextContent('Something went wrong on our side');
      expect(
        screen.getByRole('heading', {
          level: failureLevel,
          name: 'Something went wrong on our side',
        }),
      ).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
      expect(topLevelHeadings()).toEqual([title]);
      await expectNoAccessibilityViolations();
    },
  );

  it('gives a job that failed to load its own page message', async () => {
    mockFetchByPath({ '/api/jobs/1': [errorResponse(500)] });

    renderRoute('/jobs/1');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Something went wrong on our side' }),
    ).toBeInTheDocument();
    expect(topLevelHeadings()).toHaveLength(1);
    expect(document.title).toBe('Something went wrong on our side · JobBoard');
  });
});

describe('session end while loading an employer page', () => {
  it.each([
    ['edit form', '/employer/jobs/1/edit'],
    ['applicants list', '/employer/jobs/1/applications'],
  ])('asks the employer to log in again from the %s', async (_name, path) => {
    storeSession();
    mockFetchByPath({
      '/api/auth/me': [userResponse(EMPLOYER)],
      '/api/jobs/1': [errorResponse(401)],
    });

    renderRoute(path);

    expect(await screen.findByRole('heading', { level: 1, name: 'Log in' })).toBeInTheDocument();
    expect(await screen.findByText('Your login has expired')).toBeInTheDocument();
  });
});

describe('page structure while loading', () => {
  const LOADING_CASES: { path: string; user: User | null; title: string }[] = [
    { path: '/jobs/1', user: null, title: 'Job details' },
    { path: '/employer/jobs/1/edit', user: EMPLOYER, title: 'Edit job' },
    { path: '/employer/jobs/1/applications', user: EMPLOYER, title: 'Applicants' },
  ];

  it.each(LOADING_CASES)('gives $path an h1 and a title while it loads', async (page) => {
    if (page.user) {
      storeSession();
    }
    mockFetchByPath({
      ...(page.user ? { '/api/auth/me': [userResponse(page.user)] } : {}),
      '/api/jobs/1': ['pending'],
    });

    renderRoute(page.path);

    expect(await screen.findByText('Loading job…')).toBeInTheDocument();
    expect(topLevelHeadings()).toEqual([page.title]);
    expect(document.title).toBe(`${page.title} · JobBoard`);
  });

  it('gives a page behind the login an h1 while the login is checked', () => {
    storeSession();
    mockFetchByPath({ '/api/auth/me': ['pending'] });

    renderRoute('/applications');

    expect(screen.getByRole('status')).toHaveTextContent('Checking your login…');
    expect(topLevelHeadings()).toEqual(['Checking your login']);
  });
});

describe('page titles match the page shown', () => {
  it('titles an edit link with an invalid job number “Job not found”', async () => {
    storeSession();
    mockFetchByPath({ '/api/auth/me': [userResponse(EMPLOYER)] });

    renderRoute('/employer/jobs/abc/edit');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'We could not find this job' }),
    ).toBeVisible();
    expect(document.title).toBe('Job not found · JobBoard');
  });

  it('titles another employer’s job “Editing not available”', async () => {
    storeSession();
    mockFetchByPath({
      '/api/auth/me': [userResponse(EMPLOYER)],
      '/api/jobs/1': [jobResponse({ employer_id: EMPLOYER.id + 1 })],
    });

    renderRoute('/employer/jobs/1/edit');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'You can only edit your own jobs' }),
    ).toBeVisible();
    expect(document.title).toBe('Editing not available · JobBoard');
  });
});

describe('empty pages of a list', () => {
  it('offers the first page when a page of applicants is empty', async () => {
    storeSession();
    mockFetchByPath({
      '/api/auth/me': [userResponse(EMPLOYER)],
      '/api/jobs/1': [jobResponse()],
      '/api/jobs/1/applications?page=3&page_size=10': [listResponse([], { page: 3, total: 5 })],
    });

    renderRoute('/employer/jobs/1/applications?page=3');

    expect(
      await screen.findByRole('heading', {
        level: 2,
        name: 'There are no applications on this page',
      }),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'Go to the first page' })).toHaveAttribute(
      'href',
      '/employer/jobs/1/applications',
    );
  });
});

describe('unexpected errors', () => {
  it('gives an error of the page layout itself a main landmark', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    function BrokenLayout(): never {
      throw new Error('internal details');
    }

    renderRoute('/', [
      { path: '/', element: <BrokenLayout />, errorElement: <RouteErrorPage standalone /> },
    ]);

    expect(screen.getByRole('main')).toContainElement(
      screen.getByRole('heading', { level: 1, name: 'Something went wrong' }),
    );
  });
});
