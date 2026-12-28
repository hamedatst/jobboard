import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { JOB_NOT_FOUND_TITLE, NOT_JOB_OWNER_MESSAGE } from '../../jobs/messages';
import { expectNoAccessibilityViolations } from '../../test/axe';
import { installFakeBackend, storeSessionFor } from '../../test/fakeBackend';
import { renderRoute } from '../../test/renderRoute';

function setUp(path = '/employer/jobs/1/edit') {
  const backend = installFakeBackend();
  const employer = backend.addAccount({ email: 'hiring@example.com', role: 'Employer' });
  backend.addJob(employer, {
    title: 'Backend Developer',
    companyName: 'Acme Corporation',
    location: 'Berlin, Germany',
    workMode: 'Hybrid',
    employmentType: 'Full-time',
  });
  storeSessionFor(backend, employer);
  return { backend, employer, ...renderRoute(path) };
}

type User = ReturnType<typeof setUp>['user'];

function field(name: string) {
  return screen.getByRole('textbox', { name });
}

async function findForm() {
  await screen.findByRole('heading', { level: 1, name: 'Edit job' });
  return screen.getByRole('button', { name: 'Save changes' });
}

async function save(user: User) {
  await user.click(screen.getByRole('button', { name: 'Save changes' }));
}

describe('EditJobPage', () => {
  it('shows the job in the form, including its status', async () => {
    setUp();
    await findForm();

    expect(document.title).toBe('Edit “Backend Developer” · JobBoard');
    expect(field('Job title')).toHaveValue('Backend Developer');
    expect(field('Company name')).toHaveValue('Acme Corporation');
    expect(field('Location')).toHaveValue('Berlin, Germany');
    expect(screen.getByRole('radio', { name: 'Hybrid' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Full-time' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Published' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Closed' })).toHaveAccessibleDescription(
      'Hidden from the public job search. You can reopen it later.',
    );

    await expectNoAccessibilityViolations();
  });

  it('sends only the changed fields and confirms the update', async () => {
    const { backend, router, user } = setUp();
    await findForm();

    await user.clear(field('Job title'));
    await user.type(field('Job title'), 'Senior Backend Developer');
    await user.click(screen.getByRole('radio', { name: 'Remote' }));
    await user.click(screen.getByRole('radio', { name: 'Closed' }));
    await save(user);

    expect(
      await screen.findByText('Your changes to “Senior Backend Developer” have been saved.'),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/employer/jobs');
    expect(backend.requestsTo('PATCH /api/jobs/1')[0]?.body).toEqual({
      title: 'Senior Backend Developer',
      work_mode: 'Remote',
      status: 'Closed',
    });
    expect(
      await screen.findByRole('article', { name: 'Senior Backend Developer' }),
    ).toHaveTextContent('Status: Closed');
  });

  it('does not send a request when nothing changed', async () => {
    const { backend, user } = setUp();
    await findForm();

    await save(user);

    expect(
      await screen.findByText('No changes were made to “Backend Developer”.'),
    ).toBeInTheDocument();
    expect(backend.requestsTo('PATCH /api/jobs/1')).toHaveLength(0);
  });

  it('validates the edited fields', async () => {
    const { backend, user } = setUp();
    await findForm();

    await user.clear(field('Description'));
    await user.type(field('Description'), 'Too short');
    await save(user);

    expect(field('Description')).toHaveFocus();
    expect(field('Description')).toHaveAccessibleDescription(
      /Description must be at least 30 characters\./,
    );
    expect(backend.requestsTo('PATCH /api/jobs/1')).toHaveLength(0);
  });

  it("explains that another employer's job cannot be edited", async () => {
    const backend = installFakeBackend();
    const owner = backend.addAccount({ email: 'owner@example.com', role: 'Employer' });
    const other = backend.addAccount({ email: 'other@example.com', role: 'Employer' });
    backend.addJob(owner, { title: 'Backend Developer' });
    storeSessionFor(backend, other);
    renderRoute('/employer/jobs/1/edit');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'This is not your job posting' }),
    ).toBeInTheDocument();
    expect(screen.getByText(NOT_JOB_OWNER_MESSAGE)).toBeInTheDocument();
    expect(within(screen.getByRole('main')).queryByRole('textbox')).not.toBeInTheDocument();
  });

  it.each(['/employer/jobs/999/edit', '/employer/jobs/abc/edit'])(
    'reports %s as not found',
    async (path) => {
      setUp(path);

      expect(
        await screen.findByRole('heading', { level: 1, name: JOB_NOT_FOUND_TITLE }),
      ).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Go to my jobs' })).toHaveAttribute(
        'href',
        '/employer/jobs',
      );
    },
  );

  it('is reached from the dashboard', async () => {
    const { router, user } = setUp('/employer/jobs');

    await user.click(await screen.findByRole('link', { name: 'Edit Backend Developer' }));

    expect(router.state.location.pathname).toBe('/employer/jobs/1/edit');
    expect(await findForm()).toBeInTheDocument();
  });
});
