import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { expectNoAccessibilityViolations } from '../../test/axe';
import {
  installFakeBackend,
  jsonResponse,
  storeSessionFor,
  validationErrorResponse,
} from '../../test/fakeBackend';
import { renderRoute } from '../../test/renderRoute';

const DESCRIPTION = 'Build and operate the APIs behind our recruitment platform.';

function setUp() {
  const backend = installFakeBackend();
  const employer = backend.addAccount({ email: 'hiring@example.com', role: 'Employer' });
  storeSessionFor(backend, employer);
  return { backend, employer, ...renderRoute('/employer/jobs/new') };
}

type User = ReturnType<typeof setUp>['user'];

function field(name: string) {
  return screen.getByRole('textbox', { name });
}

async function fillIn(user: User) {
  await user.type(field('Job title'), '  Backend Developer ');
  await user.type(field('Company name'), 'Acme Corporation');
  await user.type(field('Location'), 'Berlin, Germany');
  await user.type(field('Description'), DESCRIPTION);
  await user.click(screen.getByRole('radio', { name: 'Hybrid' }));
  await user.click(screen.getByRole('radio', { name: 'Full-time' }));
}

function submit(user: User) {
  return user.click(screen.getByRole('button', { name: 'Publish job' }));
}

describe('CreateJobPage', () => {
  it('renders a labelled job form', async () => {
    setUp();

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Post a job' }),
    ).toBeInTheDocument();
    expect(document.title).toBe('Post a job · JobBoard');
    expect(field('Job title')).toHaveAccessibleDescription('Between 3 and 120 characters.');
    expect(field('Description')).toHaveAccessibleDescription(
      /Line breaks are kept\. Between 30 and 5,000 characters\./,
    );
    expect(screen.getByRole('group', { name: 'Work mode' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Remote' })).toHaveAccessibleDescription(
      'Work from anywhere, fully off-site.',
    );
    expect(screen.getByRole('group', { name: 'Employment type' })).toBeInTheDocument();
    // New jobs are always published; the status is chosen when editing.
    expect(screen.queryByRole('group', { name: 'Status' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Cancel' })).toHaveAttribute('href', '/employer/jobs');
    expect(screen.getByRole('link', { name: 'Back to my jobs' })).toHaveAttribute(
      'href',
      '/employer/jobs',
    );

    await expectNoAccessibilityViolations();
  });

  it('validates every field before sending and focuses the first error', async () => {
    const { backend, user } = setUp();
    await screen.findByRole('heading', { level: 1, name: 'Post a job' });

    await user.type(field('Company name'), 'A');
    await submit(user);

    expect(field('Job title')).toHaveFocus();
    expect(field('Job title')).toHaveAccessibleDescription(
      'Between 3 and 120 characters. Enter a job title.',
    );
    expect(field('Company name')).toHaveAccessibleDescription(
      /Company name must be at least 2 characters\./,
    );
    expect(field('Description')).toHaveAttribute('aria-invalid', 'true');
    expect(field('Location')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('radio', { name: 'Remote' })).toHaveAccessibleDescription(
      /Choose a work mode\./,
    );
    expect(screen.getByRole('radio', { name: 'Internship' })).toHaveAccessibleDescription(
      /Choose an employment type\./,
    );
    expect(backend.requestsTo('POST /api/jobs')).toHaveLength(0);

    await expectNoAccessibilityViolations();

    // Errors disappear as the fields are corrected.
    await user.type(field('Job title'), 'Backend Developer');
    expect(field('Job title')).not.toHaveAttribute('aria-invalid');
  });

  it('counts the characters of the description', async () => {
    const { user } = setUp();
    await screen.findByRole('heading', { level: 1, name: 'Post a job' });

    expect(screen.getByText('0 / 5,000')).toBeInTheDocument();
    await user.type(field('Description'), 'Hello 🚀');

    expect(screen.getByText('7 / 5,000')).toHaveTextContent('7 / 5,000 characters');
  });

  it('publishes the job and returns to the dashboard with a confirmation', async () => {
    const { backend, employer, router, user } = setUp();
    await screen.findByRole('heading', { level: 1, name: 'Post a job' });

    await fillIn(user);
    await submit(user);

    expect(
      await screen.findByText('Your job “Backend Developer” has been published.'),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/employer/jobs');
    expect(backend.requestsTo('POST /api/jobs')[0]?.body).toEqual({
      title: 'Backend Developer',
      company_name: 'Acme Corporation',
      description: DESCRIPTION,
      location: 'Berlin, Germany',
      work_mode: 'Hybrid',
      employment_type: 'Full-time',
    });
    expect(backend.job(1)).toMatchObject({ employerId: employer.id, status: 'Published' });
    expect(await screen.findByRole('article', { name: 'Backend Developer' })).toHaveTextContent(
      'Status: Published',
    );
  });

  it('shows validation errors returned by the server on their fields', async () => {
    const { backend, user } = setUp();
    backend.respondWith('POST /api/jobs', () =>
      validationErrorResponse('company_name', 'String should have at most 100 characters'),
    );
    await screen.findByRole('heading', { level: 1, name: 'Post a job' });

    await fillIn(user);
    await submit(user);

    await waitFor(() => {
      expect(field('Company name')).toHaveFocus();
    });
    expect(field('Company name')).toHaveAccessibleDescription(
      /String should have at most 100 characters/,
    );
  });

  it('explains a refused request without losing the entered data', async () => {
    const { backend, user } = setUp();
    backend.respondWith('POST /api/jobs', () =>
      jsonResponse(403, { detail: 'Only employer accounts can manage job postings.' }),
    );
    await screen.findByRole('heading', { level: 1, name: 'Post a job' });

    await fillIn(user);
    await submit(user);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Only employer accounts can manage job postings.');
    expect(alert).toHaveFocus();
    expect(field('Job title')).toHaveValue('  Backend Developer ');
  });

  it('is not available to candidates', async () => {
    const backend = installFakeBackend();
    storeSessionFor(backend, backend.addAccount({ email: 'cand@example.com', role: 'Candidate' }));
    renderRoute('/employer/jobs/new');

    const main = screen.getByRole('main');
    expect(
      await within(main).findByRole('heading', { level: 1, name: 'Access denied' }),
    ).toBeInTheDocument();
    expect(within(main).queryByRole('textbox')).not.toBeInTheDocument();
  });
});
