import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { CLOSED_JOB_NOTICE, JOB_NOT_FOUND_TITLE } from '../../jobs/messages';
import { expectNoAccessibilityViolations } from '../../test/axe';
import {
  installFakeBackend,
  storeSessionFor,
  type FakeAccount,
  type FakeBackend,
} from '../../test/fakeBackend';
import { renderRoute } from '../../test/renderRoute';
import type { JobStatus } from '../../types/job';

const DESCRIPTION = [
  'We are looking for a backend developer to join our platform team.',
  '',
  'Responsibilities:',
  '- Design APIs',
  '- Operate PostgreSQL databases',
].join('\n');

function setUp(status: JobStatus = 'Published') {
  const backend = installFakeBackend();
  const employer = backend.addAccount({ email: 'hiring@example.com', role: 'Employer' });
  const job = backend.addJob(employer, {
    title: 'Backend Developer',
    companyName: 'Acme Corporation',
    description: DESCRIPTION,
    location: 'Berlin, Germany',
    workMode: 'Hybrid',
    employmentType: 'Full-time',
    status,
  });
  return { backend, employer, job };
}

function signIn(backend: FakeBackend, account: FakeAccount) {
  storeSessionFor(backend, account);
}

async function findTitle(name: string) {
  return screen.findByRole('heading', { level: 1, name });
}

describe('JobDetailsPage', () => {
  it('shows the complete job to guests', async () => {
    const { backend, job } = setUp();
    renderRoute(`/jobs/${String(job.id)}`);

    await findTitle('Backend Developer');
    expect(document.title).toBe('Backend Developer · JobBoard');
    const description = screen.getByRole('region', { name: 'Job description' });
    // The full text, with its line breaks (shown with `white-space: pre-line`).
    expect(within(description).getByText(/We are looking for/).textContent).toBe(DESCRIPTION);

    const summary = screen.getByRole('region', { name: 'Job summary' });
    const terms = within(summary)
      .getAllByRole('term')
      .map((term) => term.textContent);
    const values = within(summary)
      .getAllByRole('definition')
      .map((value) => value.textContent);
    expect(Object.fromEntries(terms.map((term, index) => [term, values[index]]))).toEqual({
      Company: 'Acme Corporation',
      Location: 'Berlin, Germany',
      'Work mode': 'Hybrid',
      'Employment type': 'Full-time',
      Posted: 'Dec 1, 2026',
    });
    expect(screen.queryByRole('link', { name: 'Edit job' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Browse all jobs' })).toHaveAttribute('href', '/jobs');
    expect(backend.requestsTo(`GET /api/jobs/${String(job.id)}`)[0]?.authorization).toBeNull();

    await expectNoAccessibilityViolations();
  });

  it('opens from the search results and leads back to the same search', async () => {
    setUp();
    const { router, user } = renderRoute('/jobs?q=backend');

    await user.click(await screen.findByRole('link', { name: 'Backend Developer' }));

    await findTitle('Backend Developer');
    expect(router.state.location.pathname).toBe('/jobs/1');
    await waitFor(() => {
      expect(screen.getByRole('main')).toHaveFocus();
    });

    await user.click(screen.getByRole('link', { name: 'Back to search results' }));

    expect(router.state.location.search).toBe('?q=backend');
    expect(await screen.findByRole('searchbox', { name: 'Keywords' })).toHaveValue('backend');
  });

  it('offers the employer who owns the job to edit it', async () => {
    const { backend, employer, job } = setUp();
    signIn(backend, employer);
    renderRoute(`/jobs/${String(job.id)}`);

    await findTitle('Backend Developer');

    expect(screen.getByRole('link', { name: 'Edit job' })).toHaveAttribute(
      'href',
      `/employer/jobs/${String(job.id)}/edit`,
    );
    expect(screen.getByRole('link', { name: 'Manage my jobs' })).toHaveAttribute(
      'href',
      '/employer/jobs',
    );
    expect(screen.getByRole('region', { name: 'Job summary' })).toHaveTextContent(
      'Status: Published',
    );
  });

  it('does not offer other accounts to edit the job', async () => {
    const { backend, job } = setUp();
    const otherEmployer = backend.addAccount({ email: 'other@example.com', role: 'Employer' });
    signIn(backend, otherEmployer);
    renderRoute(`/jobs/${String(job.id)}`);

    await findTitle('Backend Developer');

    expect(screen.queryByRole('link', { name: 'Edit job' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Status:/)).not.toBeInTheDocument();
  });

  it('shows a closed job to its employer only, with an explanation', async () => {
    const { backend, employer, job } = setUp('Closed');
    signIn(backend, employer);
    renderRoute(`/jobs/${String(job.id)}`);

    await findTitle('Backend Developer');

    expect(screen.getByText(CLOSED_JOB_NOTICE)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Job summary' })).toHaveTextContent('Status: Closed');
    await expectNoAccessibilityViolations();
  });

  it.each([
    ['a guest', null],
    ['a candidate', 'Candidate'],
    ['another employer', 'Employer'],
  ] as const)('reports a closed job as not found to %s', async (_viewer, role) => {
    const { backend, job } = setUp('Closed');
    if (role) {
      signIn(backend, backend.addAccount({ email: 'viewer@example.com', role }));
    }
    renderRoute(`/jobs/${String(job.id)}`);

    await findTitle(JOB_NOT_FOUND_TITLE);

    expect(document.title).toBe(`${JOB_NOT_FOUND_TITLE} · JobBoard`);
    expect(screen.getByRole('link', { name: 'Browse open jobs' })).toHaveAttribute('href', '/jobs');
  });

  it.each(['/jobs/999', '/jobs/abc', '/jobs/0', '/jobs/99999999999'])(
    'reports %s as not found',
    async (path) => {
      const { backend } = setUp();
      renderRoute(path);

      await findTitle(JOB_NOT_FOUND_TITLE);

      // Identifiers that cannot exist are not even requested.
      const requested = backend.requests.some(({ path: requestPath }) =>
        requestPath.startsWith('/api/jobs/'),
      );
      expect(requested).toBe(path === '/jobs/999');
    },
  );

  it('shows an error with a retry when the job cannot be loaded', async () => {
    const { backend, job } = setUp();
    backend.setDatabaseAvailable(false);
    const { user } = renderRoute(`/jobs/${String(job.id)}`);

    await findTitle('We could not load this job');
    expect(screen.getByText(/temporarily unavailable/)).toBeInTheDocument();

    backend.setDatabaseAvailable(true);
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    await findTitle('Backend Developer');
  });
});
