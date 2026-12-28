/**
 * Integrated guest, candidate and employer workflows (SRS "Evaluation
 * scenarios"), driven only through the user interface: one rendering of the
 * complete application, navigating with its links and forms, against the
 * in-memory fake backend. The same workflows are checked against the real
 * stack by the manual smoke test (docs/smoke-test.md).
 */
import { act, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { APPLICATION_SUBMITTED_NOTICE, CLOSED_JOB_ITEM_NOTICE } from '../applications/messages';
import { ACCOUNT_CREATED_NOTICE, LOGGED_IN_NOTICE, LOGGED_OUT_NOTICE } from '../auth/messages';
import { pathOf } from '../navigation/locationState';
import {
  DEFAULT_PASSWORD,
  installFakeBackend,
  SAMPLE_COVER_LETTER,
  type FakeBackend,
} from '../test/fakeBackend';
import { renderRoute } from '../test/renderRoute';

const EMPLOYER = 'hiring@example.com';
const CANDIDATE = 'ada@example.com';
const JOB_TITLE = 'Platform Engineer';
const DESCRIPTION = 'Build and operate the platform that our product teams deploy to every day.';
/** The workflows type into many fields; allow more than the default 5 seconds on slow machines. */
const WORKFLOW_TIMEOUT_MS = 30_000;

type User = ReturnType<typeof renderRoute>['user'];

function accountNav() {
  return screen.getByRole('navigation', { name: 'Account' });
}

function mainNav() {
  return screen.getByRole('navigation', { name: 'Main' });
}

async function goTo(user: User, link: string) {
  await user.click(within(mainNav()).getByRole('link', { name: link }));
}

async function register(user: User, email: string, role: 'Candidate' | 'Employer') {
  await screen.findByRole('heading', { level: 1, name: 'Create your account' });
  await user.type(screen.getByRole('textbox', { name: 'Email address' }), email);
  await user.type(screen.getByLabelText('Password'), DEFAULT_PASSWORD);
  await user.click(screen.getByRole('radio', { name: role }));
  await user.click(screen.getByRole('button', { name: /^create account/i }));
  expect(await screen.findByText(ACCOUNT_CREATED_NOTICE)).toBeInTheDocument();
}

async function logIn(user: User, email: string) {
  await user.click(within(accountNav()).getByRole('link', { name: 'Log in' }));
  await screen.findByRole('heading', { level: 1, name: 'Log in' });
  await user.type(screen.getByRole('textbox', { name: 'Email address' }), email);
  await user.type(screen.getByLabelText('Password'), DEFAULT_PASSWORD);
  await user.click(screen.getByRole('button', { name: 'Log in' }));
  expect(await screen.findByText(LOGGED_IN_NOTICE)).toBeInTheDocument();
  expect(accountNav()).toHaveTextContent(email);
}

async function logOut(user: User) {
  await user.click(within(accountNav()).getByRole('button', { name: 'Log out' }));
  expect(await screen.findByText(LOGGED_OUT_NOTICE)).toBeInTheDocument();
  expect(within(accountNav()).getByRole('link', { name: 'Log in' })).toBeInTheDocument();
}

async function publishJob(user: User) {
  await goTo(user, 'My jobs');
  await user.click(await screen.findByRole('link', { name: 'Post a job' }));
  await screen.findByRole('heading', { level: 1, name: 'Post a job' });
  await user.type(screen.getByRole('textbox', { name: 'Job title' }), JOB_TITLE);
  await user.type(screen.getByRole('textbox', { name: 'Company name' }), 'Northwind Analytics');
  await user.type(screen.getByRole('textbox', { name: 'Location' }), 'Hamburg, Germany');
  await user.click(screen.getByRole('textbox', { name: 'Description' }));
  await user.paste(DESCRIPTION);
  await user.click(screen.getByRole('radio', { name: 'Remote' }));
  await user.click(screen.getByRole('radio', { name: 'Full-time' }));
  await user.click(screen.getByRole('button', { name: 'Publish job' }));
}

async function openMyApplication(user: User) {
  await goTo(user, 'My applications');
  await screen.findByRole('heading', { level: 1, name: 'My applications' });
  return within(await screen.findByRole('region', { name: 'Your applications' })).findByRole(
    'article',
    { name: JOB_TITLE },
  );
}

async function openApplicant(user: User) {
  await goTo(user, 'My jobs');
  await user.click(await screen.findByRole('link', { name: `Applicants for ${JOB_TITLE}` }));
  return screen.findByRole('article', { name: CANDIDATE });
}

/** The single application stored by the fake backend. */
function storedApplication(backend: FakeBackend) {
  return backend.application(1);
}

describe('integrated workflows', { timeout: WORKFLOW_TIMEOUT_MS }, () => {
  it('takes a job from publication through application to review', async () => {
    const backend = installFakeBackend();
    const { user, router } = renderRoute('/');

    // An employer creates an account and publishes a job.
    await user.click(within(accountNav()).getByRole('link', { name: 'Create account' }));
    await register(user, EMPLOYER, 'Employer');
    expect(accountNav()).toHaveTextContent('Employer');
    await publishJob(user);
    const posting = await screen.findByRole('article', { name: JOB_TITLE });
    expect(posting).toHaveTextContent('Status: Published');
    expect(backend.job(1)).toMatchObject({ title: JOB_TITLE, workMode: 'Remote' });
    await logOut(user);

    // A guest finds the job with keywords and filters.
    await goTo(user, 'Find jobs');
    const search = await screen.findByRole('search', { name: 'Jobs' });
    await user.type(within(search).getByRole('searchbox', { name: 'Keywords' }), 'platform');
    await user.type(within(search).getByRole('searchbox', { name: 'Location' }), 'hamburg');
    await user.selectOptions(within(search).getByRole('combobox', { name: 'Work mode' }), 'Remote');
    await user.click(within(search).getByRole('button', { name: 'Search jobs' }));
    expect(router.state.location.search).toBe('?q=platform&location=hamburg&work_mode=Remote');
    const card = await screen.findByRole('article', { name: JOB_TITLE });
    await user.click(within(card).getByRole('link', { name: JOB_TITLE }));
    await screen.findByRole('heading', { level: 1, name: JOB_TITLE });

    // The guest creates a candidate account from the job and returns to it to apply.
    await user.click(await screen.findByRole('link', { name: 'Create an account' }));
    await register(user, CANDIDATE, 'Candidate');
    expect(router.state.location.pathname).toBe('/jobs/1');
    const form = await screen.findByRole('region', { name: 'Apply for this job' });
    // The panel first checks for an existing application, then shows the form.
    await user.click(await within(form).findByRole('textbox', { name: 'Cover letter' }));
    await user.paste(SAMPLE_COVER_LETTER);
    await user.type(
      within(form).getByRole('textbox', { name: 'Résumé URL (optional)' }),
      'https://example.com/ada-cv.pdf',
    );
    await user.click(within(form).getByRole('button', { name: 'Submit application' }));
    const summary = await screen.findByRole('region', { name: 'Your application' });
    expect(summary).toHaveTextContent(APPLICATION_SUBMITTED_NOTICE);
    expect(storedApplication(backend)).toMatchObject({ status: 'Submitted', jobId: 1 });

    // The candidate follows the application.
    expect(await openMyApplication(user)).toHaveTextContent('Application status: Submitted');
    await logOut(user);

    // The employer reviews the applicant.
    await logIn(user, EMPLOYER);
    const applicant = await openApplicant(user);
    expect(applicant).toHaveTextContent(SAMPLE_COVER_LETTER);
    await user.selectOptions(
      within(applicant).getByRole('combobox', { name: 'Change status' }),
      'Reviewed',
    );
    await user.click(
      within(applicant).getByRole('button', { name: `Update status for ${CANDIDATE}` }),
    );
    expect(
      await screen.findByText(`The application from ${CANDIDATE} is now marked as Reviewed.`),
    ).toBeInTheDocument();
    expect(applicant).toHaveTextContent('Application status: Reviewed');
    expect(storedApplication(backend)?.status).toBe('Reviewed');
    await logOut(user);

    // The candidate sees the updated status.
    await logIn(user, CANDIDATE);
    expect(await openMyApplication(user)).toHaveTextContent('Application status: Reviewed');
  });

  it('stops accepting applications once the employer closes the job', async () => {
    const backend = installFakeBackend();
    const employer = backend.addAccount({ email: EMPLOYER, role: 'Employer' });
    const candidate = backend.addAccount({ email: CANDIDATE, role: 'Candidate' });
    const job = backend.addJob(employer, { title: JOB_TITLE });
    backend.addApplication(job, candidate, { status: 'Reviewed' });
    const { user } = renderRoute('/');

    await logIn(user, EMPLOYER);
    await goTo(user, 'My jobs');
    await user.click(await screen.findByRole('button', { name: `Close ${JOB_TITLE}` }));
    expect(await screen.findByText(/is now closed and hidden/)).toBeInTheDocument();
    expect(screen.getByRole('article', { name: JOB_TITLE })).toHaveTextContent('Status: Closed');
    await logOut(user);

    // Guests no longer find the job.
    await goTo(user, 'Find jobs');
    const search = await screen.findByRole('search', { name: 'Jobs' });
    await user.type(within(search).getByRole('searchbox', { name: 'Keywords' }), 'platform');
    await user.click(within(search).getByRole('button', { name: 'Search jobs' }));
    expect(
      await screen.findByRole('heading', { name: 'No jobs match your search' }),
    ).toBeInTheDocument();

    // The candidate keeps the application, marked as closed.
    await logIn(user, CANDIDATE);
    const application = await openMyApplication(user);
    expect(application).toHaveTextContent('Application status: Reviewed');
    expect(application).toHaveTextContent(CLOSED_JOB_ITEM_NOTICE);
    expect(within(application).queryByRole('link', { name: JOB_TITLE })).not.toBeInTheDocument();
  });
});

/**
 * A guest opens a job from page 2 of a search with all four filters and then
 * logs in or creates an account to apply (M5-04). The job page must keep its
 * way back to exactly those results.
 */
describe(
  'returning to the search results after logging in',
  { timeout: WORKFLOW_TIMEOUT_MS },
  () => {
    const MATCHING_JOBS = 12;
    const OPENED_JOB = 'Platform Engineer 02';

    /** Twelve jobs that match the search (two pages) and one that does not: 13 jobs. */
    function setUp() {
      const backend = installFakeBackend();
      const employer = backend.addAccount({ email: EMPLOYER, role: 'Employer' });
      for (let number = 1; number <= MATCHING_JOBS; number++) {
        backend.addJob(employer, {
          title: `Platform Engineer ${String(number).padStart(2, '0')}`,
          location: 'Berlin, Germany',
          workMode: 'Remote',
          employmentType: 'Full-time',
        });
      }
      backend.addJob(employer, { title: 'Office Manager', workMode: 'On-site' });
      return { backend, ...renderRoute('/jobs') };
    }

    type Rendered = ReturnType<typeof setUp>;

    function searchForm() {
      return screen.getByRole('search', { name: 'Jobs' });
    }

    async function resultTitles() {
      const results = await screen.findByRole('region', { name: 'Search results' });
      await within(results).findAllByRole('article');
      return within(results)
        .getAllByRole('heading', { level: 3 })
        .map((heading) => heading.textContent);
    }

    /** Searches with all four filters, moves to page 2 and opens a job there. */
    async function openJobFromSecondPage({ user, router }: Rendered): Promise<string> {
      const form = await screen.findByRole('search', { name: 'Jobs' });
      await user.type(within(form).getByRole('searchbox', { name: 'Keywords' }), 'engineer');
      await user.type(within(form).getByRole('searchbox', { name: 'Location' }), 'berlin');
      await user.selectOptions(within(form).getByRole('combobox', { name: 'Work mode' }), 'Remote');
      await user.selectOptions(
        within(form).getByRole('combobox', { name: 'Employment type' }),
        'Full-time',
      );
      await user.click(within(form).getByRole('button', { name: 'Search jobs' }));
      const pages = await screen.findByRole('navigation', { name: 'Search results pages' });
      await user.click(within(pages).getByRole('link', { name: 'Page 2' }));
      await screen.findByRole('article', { name: OPENED_JOB });
      const resultsPath = pathOf(router.state.location);
      expect(resultsPath).toContain('page=2');

      const card = screen.getByRole('article', { name: OPENED_JOB });
      await user.click(within(card).getByRole('link', { name: OPENED_JOB }));
      await screen.findByRole('heading', { level: 1, name: OPENED_JOB });
      expect(screen.getByRole('link', { name: 'Back to search results' })).toHaveAttribute(
        'href',
        resultsPath,
      );
      return resultsPath;
    }

    /** The job page after logging in: the application form and the way back. */
    async function expectJobPageWithFormAndWayBack(resultsPath: string) {
      await screen.findByRole('heading', { level: 1, name: OPENED_JOB });
      const panel = await screen.findByRole('region', { name: 'Apply for this job' });
      expect(
        await within(panel).findByRole('textbox', { name: 'Cover letter' }),
      ).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Browse all jobs' })).not.toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Back to search results' })).toHaveAttribute(
        'href',
        resultsPath,
      );
    }

    /** The search results of page 2 with the four filters filled in. */
    async function expectSecondPageOfFilteredResults(rendered: Rendered, resultsPath: string) {
      expect(pathOf(rendered.router.state.location)).toBe(resultsPath);
      expect(await resultTitles()).toEqual(['Platform Engineer 02', 'Platform Engineer 01']);
      const form = searchForm();
      expect(within(form).getByRole('searchbox', { name: 'Keywords' })).toHaveValue('engineer');
      expect(within(form).getByRole('searchbox', { name: 'Location' })).toHaveValue('berlin');
      expect(within(form).getByRole('combobox', { name: 'Work mode' })).toHaveValue('Remote');
      expect(within(form).getByRole('combobox', { name: 'Employment type' })).toHaveValue(
        'Full-time',
      );
      const pages = screen.getByRole('navigation', { name: 'Search results pages' });
      expect(within(pages).getByRole('link', { name: 'Page 2' })).toHaveAttribute(
        'aria-current',
        'page',
      );
      expect(screen.getByText('Showing 11–12 of 12 jobs.')).toBeInTheDocument();
    }

    it('creates a candidate account from the login page and returns to the same results', async () => {
      const rendered = setUp();
      const { user } = rendered;
      const resultsPath = await openJobFromSecondPage(rendered);

      await user.click(screen.getByRole('link', { name: 'Log in to apply' }));
      await screen.findByRole('heading', { level: 1, name: 'Log in' });
      await user.click(screen.getByRole('link', { name: 'Create an account' }));
      await register(user, CANDIDATE, 'Candidate');

      expect(accountNav()).toHaveTextContent(CANDIDATE);
      await expectJobPageWithFormAndWayBack(resultsPath);
      await user.click(screen.getByRole('link', { name: 'Back to search results' }));
      await expectSecondPageOfFilteredResults(rendered, resultsPath);
    });

    it('logs in with an existing account and returns to the same results', async () => {
      const rendered = setUp();
      rendered.backend.addAccount({ email: CANDIDATE, role: 'Candidate' });
      const { user } = rendered;
      const resultsPath = await openJobFromSecondPage(rendered);

      await user.click(screen.getByRole('link', { name: 'Log in to apply' }));
      await screen.findByRole('heading', { level: 1, name: 'Log in' });
      await user.type(screen.getByRole('textbox', { name: 'Email address' }), CANDIDATE);
      await user.type(screen.getByLabelText('Password'), DEFAULT_PASSWORD);
      await user.click(screen.getByRole('button', { name: 'Log in' }));

      expect(await screen.findByText(LOGGED_IN_NOTICE)).toBeInTheDocument();
      await expectJobPageWithFormAndWayBack(resultsPath);
      await user.click(screen.getByRole('link', { name: 'Back to search results' }));
      await expectSecondPageOfFilteredResults(rendered, resultsPath);
    });

    it('keeps the way back when the header links are used to register', async () => {
      const rendered = setUp();
      const { user } = rendered;
      const resultsPath = await openJobFromSecondPage(rendered);

      await user.click(within(accountNav()).getByRole('link', { name: 'Log in' }));
      await screen.findByRole('heading', { level: 1, name: 'Log in' });
      await user.click(within(accountNav()).getByRole('link', { name: 'Create account' }));
      await register(user, CANDIDATE, 'Candidate');

      await expectJobPageWithFormAndWayBack(resultsPath);
    });

    it('leads back to the same results with the browser history', async () => {
      const rendered = setUp();
      const { user, router } = rendered;
      const resultsPath = await openJobFromSecondPage(rendered);
      await user.click(screen.getByRole('link', { name: 'Log in to apply' }));
      await screen.findByRole('heading', { level: 1, name: 'Log in' });
      await user.click(screen.getByRole('link', { name: 'Create an account' }));
      await register(user, CANDIDATE, 'Candidate');
      await expectJobPageWithFormAndWayBack(resultsPath);

      // The login and registration pages are not kept in the history: one step
      // back is the job as it was opened, the next one the results.
      await act(() => router.navigate(-1));
      await expectJobPageWithFormAndWayBack(resultsPath);
      await act(() => router.navigate(-1));
      await expectSecondPageOfFilteredResults(rendered, resultsPath);
    });
  },
);
