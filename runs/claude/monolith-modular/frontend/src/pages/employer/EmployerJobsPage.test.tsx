import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { LOGIN_REQUIRED_MESSAGE, SESSION_ENDED_MESSAGE } from '../../auth/messages';
import { expectNoAccessibilityViolations } from '../../test/axe';
import {
  DEFAULT_PASSWORD,
  installFakeBackend,
  jsonResponse,
  storeSessionFor,
} from '../../test/fakeBackend';
import { renderRoute } from '../../test/renderRoute';

function setUp(path = '/employer/jobs') {
  const backend = installFakeBackend();
  const employer = backend.addAccount({ email: 'hiring@example.com', role: 'Employer' });
  const otherEmployer = backend.addAccount({ email: 'other@example.com', role: 'Employer' });
  backend.addJob(otherEmployer, { title: 'Someone else’s job' });
  backend.addJob(employer, { title: 'Backend Developer' });
  backend.addJob(employer, { title: 'Office Manager', status: 'Closed' });
  storeSessionFor(backend, employer);
  return { backend, employer, ...renderRoute(path) };
}

function postings() {
  return screen.getByRole('region', { name: 'Your job postings' });
}

async function postingTitles() {
  await waitFor(() => {
    expect(within(postings()).getByRole('status')).not.toHaveTextContent(/loading/i);
  });
  return within(postings())
    .queryAllByRole('heading', { level: 3 })
    .map((heading) => heading.textContent);
}

function posting(title: string) {
  return screen.getByRole('article', { name: title });
}

describe('EmployerJobsPage', () => {
  it("lists the employer's published and closed jobs, newest first", async () => {
    const { backend } = setUp();

    expect(await screen.findByRole('heading', { level: 1, name: 'My jobs' })).toBeInTheDocument();
    expect(document.title).toBe('My jobs · JobBoard');
    expect(await postingTitles()).toEqual(['Office Manager', 'Backend Developer']);
    expect(within(postings()).getByRole('status')).toHaveTextContent(
      'Showing 1–2 of 2 job postings.',
    );
    expect(posting('Office Manager')).toHaveTextContent('Status: Closed');
    expect(posting('Backend Developer')).toHaveTextContent('Status: Published');
    expect(
      within(posting('Backend Developer')).getByRole('link', { name: 'Backend Developer' }),
    ).toHaveAttribute('href', '/jobs/2');
    expect(screen.getByRole('link', { name: 'Edit Backend Developer' })).toHaveAttribute(
      'href',
      '/employer/jobs/2/edit',
    );
    expect(screen.getByRole('link', { name: 'Post a job' })).toHaveAttribute(
      'href',
      '/employer/jobs/new',
    );
    expect(backend.requestsTo('GET /api/employer/jobs')[0]?.authorization).toMatch(/^Bearer /);

    await expectNoAccessibilityViolations();
  });

  it('closes a published job and announces the change', async () => {
    const { backend, user } = setUp();
    await postingTitles();

    const closeButton = screen.getByRole('button', { name: 'Close Backend Developer' });
    await user.click(closeButton);

    expect(await screen.findByText(/is now closed and hidden/)).toHaveTextContent(
      '“Backend Developer” is now closed and hidden from the public job search.',
    );
    expect(backend.requestsTo('PATCH /api/jobs/2')[0]?.body).toEqual({ status: 'Closed' });
    expect(backend.job(2)?.status).toBe('Closed');
    expect(posting('Backend Developer')).toHaveTextContent('Status: Closed');
    // The same button now reopens the job and keeps the keyboard focus.
    expect(screen.getByRole('button', { name: 'Reopen Backend Developer' })).toBe(closeButton);
    expect(closeButton).toHaveFocus();
  });

  it('reopens a closed job', async () => {
    const { backend, user } = setUp();
    await postingTitles();

    await user.click(screen.getByRole('button', { name: 'Reopen Office Manager' }));

    expect(await screen.findByText(/has been reopened/)).toBeInTheDocument();
    expect(backend.requestsTo('PATCH /api/jobs/3')[0]?.body).toEqual({ status: 'Published' });
    expect(posting('Office Manager')).toHaveTextContent('Status: Published');
    expect(screen.getByRole('button', { name: 'Close Office Manager' })).toBeInTheDocument();
  });

  it('shows why a status change failed next to the job', async () => {
    const { backend, user } = setUp();
    await postingTitles();
    backend.respondWith('PATCH /api/jobs/2', () =>
      jsonResponse(403, { detail: 'You can only manage your own job postings.' }),
    );

    await user.click(screen.getByRole('button', { name: 'Close Backend Developer' }));

    expect(await within(posting('Backend Developer')).findByRole('alert')).toHaveTextContent(
      'You can only manage your own job postings.',
    );
    expect(posting('Backend Developer')).toHaveTextContent('Status: Published');
  });

  it('paginates the jobs ten per page', async () => {
    const backend = installFakeBackend();
    const employer = backend.addAccount({ email: 'busy@example.com', role: 'Employer' });
    for (let number = 1; number <= 12; number += 1) {
      backend.addJob(employer, { title: `Opening ${String(number)}` });
    }
    storeSessionFor(backend, employer);
    const { user } = renderRoute('/employer/jobs');

    expect(await postingTitles()).toHaveLength(10);
    await user.click(screen.getByRole('link', { name: 'Next page' }));

    expect(await postingTitles()).toEqual(['Opening 2', 'Opening 1']);
    expect(screen.getByRole('heading', { level: 2, name: 'Your job postings' })).toHaveFocus();
  });

  it('invites an employer without jobs to post the first one', async () => {
    const backend = installFakeBackend();
    storeSessionFor(backend, backend.addAccount({ email: 'new@example.com', role: 'Employer' }));
    renderRoute('/employer/jobs');

    expect(
      await screen.findByRole('heading', { name: 'You have not posted any jobs yet' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Post your first job' })).toHaveAttribute(
      'href',
      '/employer/jobs/new',
    );
  });

  it('sends guests to the login page and back after logging in', async () => {
    const backend = installFakeBackend();
    backend.addAccount({ email: 'hiring@example.com', role: 'Employer' });
    const { router, user } = renderRoute('/employer/jobs');

    expect(await screen.findByText(LOGIN_REQUIRED_MESSAGE)).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: 'Email address' }), 'hiring@example.com');
    await user.type(screen.getByLabelText('Password'), DEFAULT_PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'My jobs' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/employer/jobs');
  });

  it('is not available to candidates', async () => {
    const backend = installFakeBackend();
    storeSessionFor(backend, backend.addAccount({ email: 'cand@example.com', role: 'Candidate' }));
    renderRoute('/employer/jobs');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Access denied' }),
    ).toBeInTheDocument();
    expect(backend.requestsTo('GET /api/employer/jobs')).toHaveLength(0);
    expect(screen.queryByRole('link', { name: 'My jobs' })).not.toBeInTheDocument();
  });

  it('ends the session when the API rejects the access token', async () => {
    const { backend, router, user } = setUp();
    await postingTitles();
    backend.invalidateTokens();

    await user.click(screen.getByRole('button', { name: 'Close Backend Developer' }));

    expect(await screen.findByText(SESSION_ENDED_MESSAGE)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
    expect(screen.getByRole('navigation', { name: 'Account' })).toHaveTextContent('Log in');
  });

  it('is linked from the main navigation for employers', async () => {
    const { user, router } = setUp('/');

    const mainNav = screen.getByRole('navigation', { name: 'Main' });
    await user.click(await within(mainNav).findByRole('link', { name: 'My jobs' }));

    expect(router.state.location.pathname).toBe('/employer/jobs');
    expect(within(mainNav).getByRole('link', { name: 'My jobs' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });
});
