import { describe, expect, it } from 'vitest';

import { callsTo, jsonBody, jsonResponse, mockApi, mockFetch } from '../test/fetchMocks';
import { apiJob, jobPage } from '../test/jobFixtures';
import type { Job } from '../types/jobs';
import { ApiError, NETWORK_ERROR_MESSAGE, SERVER_ERROR_MESSAGE } from './httpClient';
import {
  INVALID_SEARCH_MESSAGE,
  JOB_NOT_FOUND_MESSAGE,
  NOT_EMPLOYER_MESSAGE,
  NOT_OWNER_MESSAGE,
  createJob,
  fetchEmployerJobs,
  fetchJob,
  parseJob,
  searchJobs,
  searchQuery,
  updateJob,
} from './jobsApi';

const JOB: Job = {
  id: 7,
  employerId: 2,
  title: 'Backend Engineer',
  companyName: 'Acme Corp',
  description: apiJob().description,
  location: 'Berlin, Germany',
  workMode: 'Hybrid',
  employmentType: 'Full-time',
  status: 'Published',
  createdAt: '2026-05-04T09:30:00+00:00',
  updatedAt: '2026-05-04T09:30:00+00:00',
};

const DETAILS = {
  title: 'Backend Engineer',
  companyName: 'Acme Corp',
  description: JOB.description,
  location: 'Berlin, Germany',
  workMode: 'Hybrid',
  employmentType: 'Full-time',
} as const;

async function rejection(promise: Promise<unknown>): Promise<ApiError> {
  const error: unknown = await promise.catch((caught: unknown) => caught);
  if (!(error instanceof ApiError)) {
    throw new Error('Expected an ApiError');
  }
  return error;
}

describe('searchQuery', () => {
  it('leaves out empty criteria and the first page', () => {
    expect(
      searchQuery({ query: ' ', location: '', workMode: null, employmentType: null, page: 1 }),
    ).toBe('');
  });

  it('uses the API parameter names and trims text', () => {
    expect(
      searchQuery({
        query: ' data & AI ',
        location: 'Berlin',
        workMode: 'On-site',
        employmentType: 'Part-time',
        page: 3,
      }),
    ).toBe('?q=data+%26+AI&location=Berlin&work_mode=On-site&employment_type=Part-time&page=3');
  });
});

describe('parseJob', () => {
  it('maps the API fields to the frontend model', () => {
    expect(parseJob(apiJob())).toEqual(JOB);
  });

  it.each([
    ['a missing field', { title: undefined }],
    ['an unknown work mode', { work_mode: 'Office' }],
    ['an unknown employment type', { employment_type: 'Contract' }],
    ['an unknown status', { status: 'Draft' }],
    ['an invalid timestamp', { created_at: 'yesterday' }],
    ['a string id', { id: '7' }],
  ])('rejects %s', (_, overrides) => {
    expect(parseJob({ ...apiJob(), ...overrides })).toBeNull();
  });
});

describe('searchJobs', () => {
  it('requests published jobs with the criteria and returns the page', async () => {
    const fetchMock = mockApi({
      'GET /api/jobs': () => jsonResponse(200, jobPage([apiJob()], { page: 2, total: 11 })),
    });

    const page = await searchJobs({
      query: 'engineer',
      location: '',
      workMode: 'Hybrid',
      employmentType: null,
      page: 2,
    });

    expect(page).toEqual({ items: [JOB], page: 2, pageSize: 10, total: 11 });
    const [call] = callsTo(fetchMock, 'GET /api/jobs');
    expect(Object.fromEntries(call?.query ?? [])).toEqual({
      q: 'engineer',
      work_mode: 'Hybrid',
      page: '2',
    });
  });

  it('treats malformed pages as a server error', async () => {
    mockFetch(jsonResponse(200, { items: [{ id: 1 }], page: 1, page_size: 10, total: 1 }));

    const error = await rejection(
      searchJobs({ query: '', location: '', workMode: null, employmentType: null, page: 1 }),
    );

    expect(error.message).toBe(SERVER_ERROR_MESSAGE);
  });

  it('explains rejected search criteria without pointing at form fields', async () => {
    mockFetch(jsonResponse(422, { detail: [{ loc: ['query', 'q'], msg: 'too long' }] }));

    const error = await rejection(
      searchJobs({ query: 'x', location: '', workMode: null, employmentType: null, page: 1 }),
    );

    expect(error.status).toBe(422);
    expect(error.message).toBe(INVALID_SEARCH_MESSAGE);
    expect(error.invalidFields).toEqual([]);
  });

  it('reports network failures with a friendly message', async () => {
    mockFetch(new TypeError('Failed to fetch'));

    const error = await rejection(
      searchJobs({ query: '', location: '', workMode: null, employmentType: null, page: 1 }),
    );

    expect(error.status).toBeNull();
    expect(error.message).toBe(NETWORK_ERROR_MESSAGE);
  });
});

describe('fetchJob', () => {
  it('sends the access token when one is given', async () => {
    const fetchMock = mockApi({ 'GET /api/jobs/7': () => jsonResponse(200, apiJob()) });

    expect(await fetchJob(7, { accessToken: 'token-1' })).toEqual(JOB);

    const [call] = callsTo(fetchMock, 'GET /api/jobs/7');
    expect(new Headers(call?.headers).get('Authorization')).toBe('Bearer token-1');
  });

  it('reports missing or hidden jobs as not found', async () => {
    mockApi({ 'GET /api/jobs/7': () => jsonResponse(404, { detail: 'Job not found.' }) });

    const error = await rejection(fetchJob(7));

    expect(error.status).toBe(404);
    expect(error.message).toBe(JOB_NOT_FOUND_MESSAGE);
  });
});

describe('fetchEmployerJobs', () => {
  it('requests the given page of the employer’s jobs', async () => {
    const fetchMock = mockApi({
      'GET /api/employer/jobs': () => jsonResponse(200, jobPage([], { page: 3, total: 21 })),
    });

    const page = await fetchEmployerJobs(3, { accessToken: 'token-1' });

    expect(page.total).toBe(21);
    expect(callsTo(fetchMock, 'GET /api/employer/jobs')[0]?.query.get('page')).toBe('3');
  });
});

describe('createJob', () => {
  it('posts the API field names and returns the created job', async () => {
    const fetchMock = mockApi({ 'POST /api/jobs': () => jsonResponse(201, apiJob()) });

    expect(await createJob(DETAILS, 'token-1')).toEqual(JOB);

    const [call] = callsTo(fetchMock, 'POST /api/jobs');
    expect(jsonBody(call)).toEqual({
      title: 'Backend Engineer',
      company_name: 'Acme Corp',
      description: JOB.description,
      location: 'Berlin, Germany',
      work_mode: 'Hybrid',
      employment_type: 'Full-time',
    });
    expect(new Headers(call?.headers).get('Authorization')).toBe('Bearer token-1');
  });

  it('maps rejected API fields to form fields', async () => {
    mockApi({
      'POST /api/jobs': () =>
        jsonResponse(422, {
          detail: [
            { loc: ['body', 'company_name'], msg: 'too short', type: 'string_too_short' },
            { loc: ['body', 'work_mode'], msg: 'invalid', type: 'enum' },
            { loc: ['body', 'unknown'], msg: 'invalid', type: 'extra' },
          ],
        }),
    });

    const error = await rejection(createJob(DETAILS, 'token-1'));

    expect(error.status).toBe(422);
    expect(error.invalidFields).toEqual(['companyName', 'workMode']);
  });

  it.each([
    [401, 'Your session is no longer valid. Please sign in again.'],
    [403, NOT_EMPLOYER_MESSAGE],
    [500, SERVER_ERROR_MESSAGE],
  ])('explains HTTP %i', async (status, message) => {
    mockApi({ 'POST /api/jobs': () => jsonResponse(status, { detail: 'internal detail' }) });

    const error = await rejection(createJob(DETAILS, 'token-1'));

    expect(error.status).toBe(status);
    expect(error.message).toBe(message);
  });
});

describe('updateJob', () => {
  it('sends only the changed fields', async () => {
    const fetchMock = mockApi({
      'PATCH /api/jobs/7': () => jsonResponse(200, apiJob({ status: 'Closed' })),
    });

    const job = await updateJob(7, { status: 'Closed' }, 'token-1');

    expect(job.status).toBe('Closed');
    expect(jsonBody(callsTo(fetchMock, 'PATCH /api/jobs/7')[0])).toEqual({ status: 'Closed' });
  });

  it('explains that only the owner can change a job', async () => {
    mockApi({ 'PATCH /api/jobs/7': () => jsonResponse(403, { detail: NOT_OWNER_MESSAGE }) });

    const error = await rejection(updateJob(7, { status: 'Closed' }, 'token-1'));

    expect(error.message).toBe(NOT_OWNER_MESSAGE);
  });
});
