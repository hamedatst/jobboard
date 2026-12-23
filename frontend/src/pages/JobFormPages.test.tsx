import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { CANDIDATE, EMPLOYER, storeSession } from '../test/authFixtures';
import { callsTo, jsonBody, jsonResponse, mockApi } from '../test/fetchMocks';
import { type ApiJob, apiJob, notFound, pageOf } from '../test/jobFixtures';
import { renderRoute } from '../test/renderRoute';

const signedIn = () => jsonResponse(200, EMPLOYER);
const DESCRIPTION = 'Design, build and run the services behind our hiring platform.';

type User = ReturnType<typeof userEvent.setup>;

async function fillJobForm(user: User) {
  await user.type(screen.getByLabelText('Job title'), '  Platform Engineer ');
  await user.type(screen.getByLabelText('Company name'), 'Acme Corp');
  await user.type(screen.getByLabelText('Location'), 'Lisbon, Portugal');
  await user.selectOptions(screen.getByLabelText('Work mode'), 'Remote');
  await user.selectOptions(screen.getByLabelText('Employment type'), 'Part-time');
  await user.type(screen.getByLabelText('Job description'), DESCRIPTION);
}

describe('post a job page', () => {
  it('is only available to employers', () => {
    storeSession(CANDIDATE);
    mockApi({ 'GET /api/auth/me': () => jsonResponse(200, CANDIDATE) });
    renderRoute('/employer/jobs/new');

    expect(
      screen.getByRole('heading', { level: 1, name: 'This page isn’t available to your account' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Publish job' })).not.toBeInTheDocument();
  });

  it('presents labelled fields with guidance', async () => {
    storeSession(EMPLOYER);
    mockApi({ 'GET /api/auth/me': signedIn });
    renderRoute('/employer/jobs/new');

    expect(screen.getByRole('heading', { level: 1, name: 'Post a job' })).toBeInTheDocument();
    expect(screen.getByLabelText('Job title')).toHaveAccessibleDescription(
      'For example “Backend Engineer”. 3–120 characters.',
    );
    expect(screen.getByLabelText('Job description')).toHaveAccessibleDescription(
      /30–5,000 characters\. 0 \/ 5,000 characters/,
    );
    expect(screen.getByLabelText('Work mode')).toBeRequired();
    expect(screen.queryByRole('group', { name: 'Status' })).not.toBeInTheDocument();
    await waitFor(() => {
      expect(document.title).toBe('Post a job · JobBoard');
    });
  });

  it('validates every field before sending and focuses the first problem', async () => {
    storeSession(EMPLOYER);
    const fetchMock = mockApi({ 'GET /api/auth/me': signedIn });
    const user = userEvent.setup();
    renderRoute('/employer/jobs/new');

    await user.type(screen.getByLabelText('Company name'), 'A');
    await user.type(screen.getByLabelText('Job description'), 'Too short.');
    await user.click(screen.getByRole('button', { name: 'Publish job' }));

    expect(screen.getByLabelText('Job title')).toHaveFocus();
    expect(screen.getByLabelText('Job title')).toHaveAccessibleDescription(/Enter a job title\.$/);
    expect(screen.getByLabelText('Job title')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Use 2 to 100 characters for the company name.')).toBeInTheDocument();
    expect(screen.getByText('Enter a location.')).toBeInTheDocument();
    expect(screen.getByText('Choose a work mode.')).toBeInTheDocument();
    expect(screen.getByText('Choose an employment type.')).toBeInTheDocument();
    expect(
      screen.getByText('Use 30 to 5,000 characters for the job description.'),
    ).toBeInTheDocument();
    expect(callsTo(fetchMock, 'POST /api/jobs')).toHaveLength(0);

    // Errors update as the employer corrects the fields.
    await user.type(screen.getByLabelText('Job title'), 'Platform Engineer');
    expect(screen.queryByText('Enter a job title.')).not.toBeInTheDocument();
  });

  it('publishes the job and returns to the dashboard with a confirmation', async () => {
    storeSession(EMPLOYER, { accessToken: 'employer-token' });
    const created = apiJob({ id: 12, title: 'Platform Engineer' });
    const fetchMock = mockApi({
      'GET /api/auth/me': signedIn,
      'POST /api/jobs': () => jsonResponse(201, created),
      'GET /api/employer/jobs': pageOf([created]),
    });
    const user = userEvent.setup();
    const { router } = renderRoute('/employer/jobs/new');

    await fillJobForm(user);
    await user.click(screen.getByRole('button', { name: 'Publish job' }));

    expect(await screen.findByText('Job published')).toBeInTheDocument();
    expect(screen.getByText('“Platform Engineer” is now visible in job search.')).toBeVisible();
    expect(router.state.location.pathname).toBe('/employer/jobs');
    // The confirmation is shown once: the history entry no longer carries it.
    await waitFor(() => {
      expect(router.state.location.state).toBeNull();
    });
    expect(screen.getByText('Job published')).toBeInTheDocument();
    const [request] = callsTo(fetchMock, 'POST /api/jobs');
    expect(jsonBody(request)).toEqual({
      title: 'Platform Engineer',
      company_name: 'Acme Corp',
      description: DESCRIPTION,
      location: 'Lisbon, Portugal',
      work_mode: 'Remote',
      employment_type: 'Part-time',
    });
    expect(new Headers(request?.headers).get('Authorization')).toBe('Bearer employer-token');
  });

  it('shows the fields the API rejects', async () => {
    storeSession(EMPLOYER);
    mockApi({
      'GET /api/auth/me': signedIn,
      'POST /api/jobs': () =>
        jsonResponse(422, {
          detail: [{ loc: ['body', 'location'], msg: 'too short', type: 'string_too_short' }],
        }),
    });
    const user = userEvent.setup();
    renderRoute('/employer/jobs/new');

    await fillJobForm(user);
    await user.click(screen.getByRole('button', { name: 'Publish job' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Some details are missing or invalid.',
    );
    expect(screen.getByLabelText('Location')).toHaveFocus();
    expect(screen.getByLabelText('Location')).toHaveAccessibleDescription(
      /Use 2 to 100 characters for the location\.$/,
    );
  });

  it('explains when the account may not publish jobs', async () => {
    storeSession(EMPLOYER);
    mockApi({
      'GET /api/auth/me': signedIn,
      'POST /api/jobs': () =>
        jsonResponse(403, { detail: 'Only employer accounts can manage job postings.' }),
    });
    const user = userEvent.setup();
    renderRoute('/employer/jobs/new');

    await fillJobForm(user);
    await user.click(screen.getByRole('button', { name: 'Publish job' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Only employer accounts can manage job postings.',
    );
  });
});

describe('edit job page', () => {
  const JOB: ApiJob = apiJob({ id: 7 });

  it('prefills the form and saves the changes, including the status', async () => {
    storeSession(EMPLOYER);
    const fetchMock = mockApi({
      'GET /api/auth/me': signedIn,
      'GET /api/jobs/7': () => jsonResponse(200, JOB),
      'PATCH /api/jobs/7': ({ body }) => jsonResponse(200, { ...JOB, ...(body as object) }),
      'GET /api/employer/jobs': pageOf([JOB]),
    });
    const user = userEvent.setup();
    const { router } = renderRoute('/employer/jobs/7/edit');

    const title = await screen.findByLabelText('Job title');
    expect(title).toHaveValue('Backend Engineer');
    expect(screen.getByLabelText('Work mode')).toHaveValue('Hybrid');
    expect(screen.getByLabelText('Job description')).toHaveValue(JOB.description);
    const status = screen.getByRole('group', { name: 'Status' });
    expect(within(status).getByRole('radio', { name: 'Published' })).toBeChecked();

    await user.clear(title);
    await user.type(title, 'Senior Backend Engineer');
    await user.click(within(status).getByRole('radio', { name: 'Closed' }));
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText('Changes saved')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/employer/jobs');
    expect(jsonBody(callsTo(fetchMock, 'PATCH /api/jobs/7')[0])).toEqual({
      title: 'Senior Backend Engineer',
      company_name: 'Acme Corp',
      description: JOB.description,
      location: 'Berlin, Germany',
      work_mode: 'Hybrid',
      employment_type: 'Full-time',
      status: 'Closed',
    });
  });

  it('does not offer the form for another employer’s job', async () => {
    storeSession(EMPLOYER);
    const fetchMock = mockApi({
      'GET /api/auth/me': signedIn,
      'GET /api/jobs/7': () => jsonResponse(200, apiJob({ employer_id: 99 })),
    });
    renderRoute('/employer/jobs/7/edit');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'You can’t edit this job' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument();
    expect(callsTo(fetchMock, 'PATCH /api/jobs/7')).toHaveLength(0);
  });

  it('shows the API’s ownership error if the job changed hands', async () => {
    storeSession(EMPLOYER);
    mockApi({
      'GET /api/auth/me': signedIn,
      'GET /api/jobs/7': () => jsonResponse(200, JOB),
      'PATCH /api/jobs/7': () =>
        jsonResponse(403, { detail: 'You can only change your own job postings.' }),
    });
    const user = userEvent.setup();
    renderRoute('/employer/jobs/7/edit');

    await user.click(await screen.findByRole('button', { name: 'Save changes' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'You can only change your own job postings.',
    );
  });

  it('reports unknown jobs', async () => {
    storeSession(EMPLOYER);
    mockApi({ 'GET /api/auth/me': signedIn, 'GET /api/jobs/7': notFound });
    renderRoute('/employer/jobs/7/edit');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'This job isn’t available' }),
    ).toBeInTheDocument();
  });

  it('is only available to employers', () => {
    storeSession(CANDIDATE);
    mockApi({ 'GET /api/auth/me': () => jsonResponse(200, CANDIDATE) });
    renderRoute('/employer/jobs/7/edit');

    expect(
      screen.getByRole('heading', { level: 1, name: 'This page isn’t available to your account' }),
    ).toBeInTheDocument();
  });
});
