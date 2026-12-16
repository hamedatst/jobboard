import { describe, expect, it } from 'vitest';
import { EMPTY_SEARCH } from '../features/jobs/jobSearchParams';
import { errorResponse } from '../test/auth';
import { jsonResponse, mockFetch, recordedRequest } from '../test/http';
import { jobPageResponse, jobPayload, jobResponse } from '../test/jobs';
import { ApiError, UnexpectedResponseError } from './client';
import {
  createJob,
  fetchEmployerJobs,
  fetchJob,
  jobSearchQuery,
  searchJobs,
  setJobStatus,
  updateJob,
} from './jobs';

const INPUT = {
  title: 'Data Analyst',
  companyName: 'Globex',
  description: 'Analyse hiring data and build dashboards for our clients.',
  location: 'Bologna',
  workMode: 'Remote',
  employmentType: 'Part-time',
} as const;

describe('job API', () => {
  it('builds search queries with only the filters that are set', () => {
    expect(jobSearchQuery(EMPTY_SEARCH)).toBe('page=1&page_size=10');
    expect(
      jobSearchQuery({
        query: '  data & ai ',
        location: ' Ferrara ',
        workMode: 'On-site',
        employmentType: 'Internship',
        page: 3,
      }),
    ).toBe(
      'q=data+%26+ai&location=Ferrara&work_mode=On-site&employment_type=Internship&page=3&page_size=10',
    );
  });

  it('searches jobs and converts the response', async () => {
    const fetchMock = mockFetch(jobPageResponse([jobPayload()], { total: 11 }));

    const page = await searchJobs({ ...EMPTY_SEARCH, query: 'acme' });

    expect(recordedRequest(fetchMock, 0).url).toBe('/api/jobs?q=acme&page=1&page_size=10');
    expect(page).toEqual({
      items: [
        {
          id: 1,
          employerId: 2,
          title: 'Backend Engineer',
          companyName: 'Acme Corp',
          description: jobPayload().description,
          location: 'Ferrara, Italy',
          workMode: 'Hybrid',
          employmentType: 'Full-time',
          status: 'Published',
          createdAt: '2026-12-01T09:00:00Z',
          updatedAt: '2026-12-01T09:00:00Z',
        },
      ],
      page: 1,
      pageSize: 10,
      total: 11,
    });
  });

  it.each([
    ['a missing items array', { page: 1, page_size: 10, total: 0 }],
    [
      'an unknown work mode',
      { items: [jobPayload({ work_mode: 'Anywhere' })], page: 1, page_size: 10, total: 1 },
    ],
    [
      'a job without a title',
      { items: [{ ...jobPayload(), title: null }], page: 1, page_size: 10, total: 1 },
    ],
  ])('rejects a search response with %s', async (_name, body) => {
    mockFetch(jsonResponse(200, body));

    await expect(searchJobs(EMPTY_SEARCH)).rejects.toBeInstanceOf(UnexpectedResponseError);
  });

  it('loads one job and reports a missing job as a 404 API error', async () => {
    const fetchMock = mockFetch(jobResponse({ id: 7 }), errorResponse(404));

    expect((await fetchJob(7)).id).toBe(7);
    await expect(fetchJob(8)).rejects.toMatchObject({ status: 404 });
    expect(recordedRequest(fetchMock, 0).headers.has('Authorization')).toBe(false);
    expect(recordedRequest(fetchMock, 1).url).toBe('/api/jobs/8');
  });

  it('sends the access token when loading a job for a logged-in user', async () => {
    const fetchMock = mockFetch(jobResponse({ status: 'Closed' }));

    const job = await fetchJob(7, { accessToken: 'token-1' });

    expect(recordedRequest(fetchMock, 0).headers.get('Authorization')).toBe('Bearer token-1');
    expect(job.status).toBe('Closed');
  });

  it('lists the employer jobs with the access token', async () => {
    const fetchMock = mockFetch(jobPageResponse([], { page: 2 }));

    await fetchEmployerJobs('token-1', 2);

    const request = recordedRequest(fetchMock, 0);
    expect(request.url).toBe('/api/employer/jobs?page=2&page_size=10');
    expect(request.headers.get('Authorization')).toBe('Bearer token-1');
  });

  it('creates a job with the API field names', async () => {
    const fetchMock = mockFetch(jobResponse({ id: 5 }, 201));

    const job = await createJob('token-1', INPUT);

    const request = recordedRequest(fetchMock, 0);
    expect(request.method).toBe('POST');
    expect(request.url).toBe('/api/jobs');
    expect(request.headers.get('Authorization')).toBe('Bearer token-1');
    expect(request.json).toEqual({
      title: 'Data Analyst',
      company_name: 'Globex',
      description: INPUT.description,
      location: 'Bologna',
      work_mode: 'Remote',
      employment_type: 'Part-time',
    });
    expect(job.id).toBe(5);
  });

  it('updates only the given fields and changes the status', async () => {
    const fetchMock = mockFetch(jobResponse(), jobResponse({ status: 'Closed' }));

    await updateJob('token-1', 3, { title: 'Lead Engineer', workMode: 'Remote' });
    const closed = await setJobStatus('token-1', 3, 'Closed');

    expect(recordedRequest(fetchMock, 0)).toMatchObject({
      method: 'PATCH',
      url: '/api/jobs/3',
      json: { title: 'Lead Engineer', work_mode: 'Remote' },
    });
    expect(recordedRequest(fetchMock, 1).json).toEqual({ status: 'Closed' });
    expect(closed.status).toBe('Closed');
  });

  it('passes on permission errors', async () => {
    mockFetch(errorResponse(403));

    await expect(setJobStatus('token-1', 3, 'Closed')).rejects.toBeInstanceOf(ApiError);
  });
});
