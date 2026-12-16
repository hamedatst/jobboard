import { screen } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { expectNoAccessibilityViolations } from '../test/accessibility';
import {
  CANDIDATE,
  EMPLOYER,
  STORED_TOKEN,
  errorResponse,
  storeSession,
  userResponse,
} from '../test/auth';
import { jsonResponse, mockFetchByPath, recordedRequest } from '../test/http';
import { jobPageResponse, jobPayload, jobResponse } from '../test/jobs';
import { renderRoute } from '../test/renderRoute';

const DESCRIPTION = 'Analyse hiring data and build dashboards for our clients.';

async function fillValidJob(user: UserEvent) {
  await user.type(screen.getByRole('textbox', { name: 'Job title' }), '  Data Analyst ');
  await user.type(screen.getByRole('textbox', { name: 'Company name' }), 'Globex');
  await user.type(screen.getByRole('textbox', { name: 'Location' }), 'Bologna');
  await user.selectOptions(screen.getByRole('combobox', { name: 'Work mode' }), 'Remote');
  await user.selectOptions(screen.getByRole('combobox', { name: 'Employment type' }), 'Part-time');
  await user.type(screen.getByRole('textbox', { name: 'Description' }), DESCRIPTION);
}

async function openNewJobPage() {
  const view = renderRoute('/employer/jobs/new');
  await screen.findByRole('heading', { level: 1, name: 'Post a job' });
  return view;
}

describe('create job page', () => {
  it('validates the form before sending anything', async () => {
    storeSession();
    const fetchMock = mockFetchByPath({ '/api/auth/me': [userResponse(EMPLOYER)] });
    const user = userEvent.setup();
    await openNewJobPage();

    await user.click(screen.getByRole('button', { name: 'Publish job' }));

    const title = screen.getByRole('textbox', { name: 'Job title' });
    expect(title).toHaveFocus();
    expect(title).toHaveAccessibleDescription(/Enter a job title\./);
    expect(screen.getByRole('combobox', { name: 'Work mode' })).toHaveAccessibleDescription(
      'Choose a work mode.',
    );
    expect(screen.getByRole('textbox', { name: 'Description' })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await expectNoAccessibilityViolations();

    await user.type(screen.getByRole('textbox', { name: 'Description' }), 'Too short');
    expect(screen.getByRole('textbox', { name: 'Description' })).toHaveAccessibleDescription(
      /Description must be at least 30 characters\./,
    );
  });

  it('publishes the job and returns to the job list', async () => {
    storeSession();
    const fetchMock = mockFetchByPath({
      '/api/auth/me': [userResponse(EMPLOYER)],
      '/api/jobs': [jobResponse({ id: 9, title: 'Data Analyst' }, 201)],
      '/api/employer/jobs?page=1&page_size=10': [
        jobPageResponse([jobPayload({ id: 9, title: 'Data Analyst' })]),
      ],
    });
    const user = userEvent.setup();
    const { router } = await openNewJobPage();

    await fillValidJob(user);
    await user.click(screen.getByRole('button', { name: 'Publish job' }));

    expect(await screen.findByText('Job published')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/employer/jobs');
    const request = recordedRequest(fetchMock, 1);
    expect(request.method).toBe('POST');
    expect(request.headers.get('Authorization')).toBe(`Bearer ${STORED_TOKEN}`);
    expect(request.json).toEqual({
      title: 'Data Analyst',
      company_name: 'Globex',
      description: DESCRIPTION,
      location: 'Bologna',
      work_mode: 'Remote',
      employment_type: 'Part-time',
    });
  });

  it('shows fields the API rejected', async () => {
    storeSession();
    mockFetchByPath({
      '/api/auth/me': [userResponse(EMPLOYER)],
      '/api/jobs': [
        jsonResponse(422, {
          detail: [{ loc: ['body', 'company_name'], msg: 'Too short', type: 'string_too_short' }],
        }),
      ],
    });
    const user = userEvent.setup();
    await openNewJobPage();

    await fillValidJob(user);
    await user.click(screen.getByRole('button', { name: 'Publish job' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Some details are not valid');
    expect(screen.getByRole('textbox', { name: 'Company name' })).toHaveAccessibleDescription(
      '2 to 100 characters. Enter a company name of 2 to 100 characters.',
    );
  });

  it('explains connection problems and keeps the entered values', async () => {
    storeSession();
    mockFetchByPath({
      '/api/auth/me': [userResponse(EMPLOYER)],
      '/api/jobs': [new TypeError('Failed to fetch')],
    });
    const user = userEvent.setup();
    await openNewJobPage();

    await fillValidJob(user);
    await user.click(screen.getByRole('button', { name: 'Publish job' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('We could not reach JobBoard');
    expect(screen.getByRole('textbox', { name: 'Company name' })).toHaveValue('Globex');
  });

  it('is not available to candidates', async () => {
    storeSession();
    mockFetchByPath({ '/api/auth/me': [userResponse(CANDIDATE)] });

    renderRoute('/employer/jobs/new');

    expect(
      await screen.findByRole('heading', { name: 'This page is for employers' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Publish job' })).not.toBeInTheDocument();
  });
});

describe('edit job page', () => {
  it('saves changes to an owned job', async () => {
    storeSession();
    const fetchMock = mockFetchByPath({
      '/api/auth/me': [userResponse(EMPLOYER)],
      '/api/jobs/1': [jobResponse(), jobResponse({ title: 'Lead Backend Engineer' })],
      '/api/employer/jobs?page=1&page_size=10': [jobPageResponse([jobPayload()])],
    });
    const user = userEvent.setup();
    renderRoute('/employer/jobs/1/edit');

    const title = await screen.findByRole('textbox', { name: 'Job title' });
    expect(title).toHaveValue('Backend Engineer');
    expect(screen.getByRole('combobox', { name: 'Work mode' })).toHaveValue('Hybrid');
    await expectNoAccessibilityViolations();
    await user.clear(title);
    await user.type(title, 'Lead Backend Engineer');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText('Changes saved')).toBeInTheDocument();
    expect(recordedRequest(fetchMock, 1).headers.get('Authorization')).toBe(
      `Bearer ${STORED_TOKEN}`,
    );
    const request = recordedRequest(fetchMock, 2);
    expect(request.method).toBe('PATCH');
    expect(request.json).toMatchObject({ title: 'Lead Backend Engineer', work_mode: 'Hybrid' });
  });

  it('refuses jobs of other employers', async () => {
    storeSession();
    mockFetchByPath({
      '/api/auth/me': [userResponse(EMPLOYER)],
      '/api/jobs/1': [jobResponse({ employer_id: 99 })],
    });

    renderRoute('/employer/jobs/1/edit');

    expect(
      await screen.findByRole('heading', { name: 'You can only edit your own jobs' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument();
  });

  it('explains that saving does not reopen a closed job', async () => {
    storeSession();
    mockFetchByPath({
      '/api/auth/me': [userResponse(EMPLOYER)],
      '/api/jobs/1': [jobResponse({ status: 'Closed' })],
    });

    renderRoute('/employer/jobs/1/edit');

    expect(await screen.findByText('This job is closed')).toBeInTheDocument();
  });

  it('reports a missing job', async () => {
    storeSession();
    mockFetchByPath({
      '/api/auth/me': [userResponse(EMPLOYER)],
      '/api/jobs/5': [errorResponse(404)],
    });

    renderRoute('/employer/jobs/5/edit');

    expect(
      await screen.findByRole('heading', { name: 'We could not find this job' }),
    ).toBeInTheDocument();
  });
});
