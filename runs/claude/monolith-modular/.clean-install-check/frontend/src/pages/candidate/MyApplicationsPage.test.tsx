import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { CLOSED_JOB_ITEM_NOTICE } from '../../applications/messages';
import { LOGIN_REQUIRED_MESSAGE } from '../../auth/messages';
import { expectNoAccessibilityViolations } from '../../test/axe';
import {
  DEFAULT_PASSWORD,
  installFakeBackend,
  jsonResponse,
  SAMPLE_COVER_LETTER,
  storeSessionFor,
} from '../../test/fakeBackend';
import { renderRoute } from '../../test/renderRoute';

function setUp(path = '/applications') {
  const backend = installFakeBackend();
  const employer = backend.addAccount({ email: 'hiring@example.com', role: 'Employer' });
  const candidate = backend.addAccount({ email: 'ada@example.com', role: 'Candidate' });
  const other = backend.addAccount({ email: 'grace@example.com', role: 'Candidate' });
  const backendJob = backend.addJob(employer, { title: 'Backend Developer', companyName: 'Acme' });
  const closedJob = backend.addJob(employer, { title: 'Data Analyst', companyName: 'Numbers Ltd' });
  backend.addApplication(backendJob, other);
  backend.addApplication(backendJob, candidate, { resumeUrl: null });
  backend.addApplication(closedJob, candidate, {
    status: 'Rejected',
    updatedAt: '2026-12-20T15:00:00Z',
  });
  closedJob.status = 'Closed';
  storeSessionFor(backend, candidate);
  return { backend, candidate, backendJob, ...renderRoute(path) };
}

function applicationsRegion() {
  return screen.getByRole('region', { name: 'Your applications' });
}

async function applicationTitles() {
  await waitFor(() => {
    expect(within(applicationsRegion()).getByRole('status')).not.toHaveTextContent(/loading/i);
  });
  return within(applicationsRegion())
    .queryAllByRole('heading', { level: 3 })
    .map((heading) => heading.textContent);
}

function application(title: string) {
  return screen.getByRole('article', { name: title });
}

describe('MyApplicationsPage', () => {
  it("lists the candidate's own applications with job, date and status, newest first", async () => {
    const { backend } = setUp();

    expect(
      await screen.findByRole('heading', { level: 1, name: 'My applications' }),
    ).toBeInTheDocument();
    expect(document.title).toBe('My applications · JobBoard');
    expect(await applicationTitles()).toEqual(['Data Analyst', 'Backend Developer']);
    expect(within(applicationsRegion()).getByRole('status')).toHaveTextContent(
      'Showing 1–2 of 2 applications.',
    );

    const open = application('Backend Developer');
    expect(within(open).getByRole('link', { name: 'Backend Developer' })).toHaveAttribute(
      'href',
      '/jobs/1',
    );
    expect(open).toHaveTextContent('Acme');
    expect(open).toHaveTextContent('Applied Dec 10, 2026');
    expect(open).not.toHaveTextContent('status updated');
    expect(open).toHaveTextContent('Application status: Submitted');
    expect(open).toHaveTextContent('Waiting for the employer to review your application.');

    const closed = application('Data Analyst');
    expect(within(closed).queryByRole('link', { name: 'Data Analyst' })).not.toBeInTheDocument();
    expect(closed).toHaveTextContent('Application status: Rejected');
    expect(closed).toHaveTextContent('Applied Dec 10, 2026');
    expect(closed).toHaveTextContent('status updated Dec 20, 2026');
    expect(closed).toHaveTextContent(CLOSED_JOB_ITEM_NOTICE);

    expect(backend.requestsTo('GET /api/me/applications')[0]?.authorization).toMatch(/^Bearer /);
    await expectNoAccessibilityViolations();
  });

  it('shows the cover letter and résumé link the candidate sent on request', async () => {
    const { user } = setUp();
    await applicationTitles();
    const item = application('Data Analyst');

    expect(within(item).getByText(SAMPLE_COVER_LETTER)).not.toBeVisible();
    await user.click(within(item).getByText('Your cover letter and résumé'));

    expect(within(item).getByText(SAMPLE_COVER_LETTER)).toBeVisible();
    const resume = within(item).getByRole('link', {
      name: 'https://example.com/cv.pdf (opens in a new tab)',
    });
    expect(resume).toHaveAttribute('href', 'https://example.com/cv.pdf');
    expect(resume).toHaveAttribute('target', '_blank');
    expect(resume).toHaveAttribute('rel', 'noopener noreferrer');
    expect(application('Backend Developer')).toHaveTextContent('No résumé link provided.');
  });

  it('opens a job and leads back to the applications', async () => {
    const { user } = setUp();
    await applicationTitles();

    await user.click(screen.getByRole('link', { name: 'Backend Developer' }));

    await screen.findByRole('heading', { level: 1, name: 'Backend Developer' });
    expect(await screen.findByRole('region', { name: 'Your application' })).toHaveTextContent(
      'Application status: Submitted',
    );
    expect(screen.getByRole('link', { name: 'Back to my applications' })).toHaveAttribute(
      'href',
      '/applications',
    );
  });

  it('paginates the applications ten per page', async () => {
    const backend = installFakeBackend();
    const employer = backend.addAccount({ email: 'hiring@example.com', role: 'Employer' });
    const candidate = backend.addAccount({ email: 'busy@example.com', role: 'Candidate' });
    for (let number = 1; number <= 12; number += 1) {
      backend.addApplication(
        backend.addJob(employer, { title: `Role ${String(number)}` }),
        candidate,
      );
    }
    storeSessionFor(backend, candidate);
    const { user, router } = renderRoute('/applications');

    expect(await applicationTitles()).toHaveLength(10);
    await user.click(screen.getByRole('link', { name: 'Next page' }));

    expect(await applicationTitles()).toEqual(['Role 2', 'Role 1']);
    expect(router.state.location.search).toBe('?page=2');
    expect(screen.getByRole('heading', { level: 2, name: 'Your applications' })).toHaveFocus();
  });

  it('invites a candidate without applications to browse jobs', async () => {
    const backend = installFakeBackend();
    storeSessionFor(backend, backend.addAccount({ email: 'new@example.com', role: 'Candidate' }));
    renderRoute('/applications');

    expect(
      await screen.findByRole('heading', { name: 'You have not applied for any jobs yet' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Browse jobs' })).toHaveAttribute('href', '/jobs');
    await expectNoAccessibilityViolations();
  });

  it('shows an error with a retry when the applications cannot be loaded', async () => {
    const backend = installFakeBackend();
    storeSessionFor(backend, backend.addAccount({ email: 'ada@example.com', role: 'Candidate' }));
    let available = false;
    backend.respondWith('GET /api/me/applications', () =>
      available
        ? jsonResponse(200, { items: [], page: 1, page_size: 10, total: 0 })
        : jsonResponse(500, { detail: 'Internal Server Error' }),
    );
    const { user } = renderRoute('/applications');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('JobBoard is temporarily unavailable.');
    available = true;
    await user.click(within(alert).getByRole('button', { name: 'Try again' }));

    expect(
      await screen.findByRole('heading', { name: 'You have not applied for any jobs yet' }),
    ).toBeInTheDocument();
  });

  it('sends guests to the login page and back after logging in', async () => {
    const backend = installFakeBackend();
    backend.addAccount({ email: 'ada@example.com', role: 'Candidate' });
    const { router, user } = renderRoute('/applications');

    expect(await screen.findByText(LOGIN_REQUIRED_MESSAGE)).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: 'Email address' }), 'ada@example.com');
    await user.type(screen.getByLabelText('Password'), DEFAULT_PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'My applications' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/applications');
  });

  it('is not available to employers', async () => {
    const backend = installFakeBackend();
    storeSessionFor(backend, backend.addAccount({ email: 'hiring@example.com', role: 'Employer' }));
    renderRoute('/applications');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Access denied' }),
    ).toBeInTheDocument();
    expect(backend.requestsTo('GET /api/me/applications')).toHaveLength(0);
    expect(screen.queryByRole('link', { name: 'My applications' })).not.toBeInTheDocument();
  });

  it('is linked from the main navigation and the home page for candidates', async () => {
    const { user, router } = setUp('/');

    const mainNav = screen.getByRole('navigation', { name: 'Main' });
    const navLink = await within(mainNav).findByRole('link', { name: 'My applications' });
    expect(
      within(screen.getByRole('main')).getByRole('link', { name: 'My applications' }),
    ).toHaveAttribute('href', '/applications');
    await user.click(navLink);

    expect(router.state.location.pathname).toBe('/applications');
    expect(within(mainNav).getByRole('link', { name: 'My applications' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });
});
