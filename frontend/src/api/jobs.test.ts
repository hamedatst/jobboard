import { describe, expect, it } from 'vitest';

import { installFakeBackend, jsonResponse } from '../test/fakeBackend';
import { ApiError, UNEXPECTED_ERROR_MESSAGE, VALIDATION_ERROR_MESSAGE } from './client';
import {
  createJob,
  fetchEmployerJobs,
  fetchJob,
  jobFieldErrors,
  jobFilterParams,
  searchJobs,
  updateJob,
} from './jobs';

const DETAILS = {
  title: 'Backend Developer',
  companyName: 'Acme Corporation',
  description: 'Build and operate the APIs behind our recruitment platform.',
  location: 'Berlin, Germany',
  workMode: 'Hybrid',
  employmentType: 'Full-time',
} as const;

function setUpEmployer() {
  const backend = installFakeBackend();
  const employer = backend.addAccount({ email: 'hiring@example.com', role: 'Employer' });
  return { backend, employer, accessToken: backend.issueToken(employer) };
}

describe('job API', () => {
  it('searches with the filters that are set, the page and the default page size', async () => {
    const backend = installFakeBackend();

    await searchJobs(
      { q: '  python ', location: 'Berlin', workMode: 'Remote', employmentType: null },
      2,
    );

    const [request] = backend.requestsTo('GET /api/jobs');
    expect(Object.fromEntries(request?.query ?? [])).toEqual({
      q: 'python',
      location: 'Berlin',
      work_mode: 'Remote',
      page: '2',
      page_size: '10',
    });
    expect(request?.authorization).toBeNull();
  });

  it('leaves out empty filters', () => {
    expect(
      jobFilterParams({ q: ' ', location: '', workMode: null, employmentType: null }).toString(),
    ).toBe('');
    expect(
      jobFilterParams({
        q: 'C++ & Go',
        location: '',
        workMode: null,
        employmentType: 'Part-time',
      }).toString(),
    ).toBe('q=C%2B%2B+%26+Go&employment_type=Part-time');
  });

  it('decodes a page of jobs with camel-cased fields', async () => {
    const backend = installFakeBackend();
    const employer = backend.addAccount({ email: 'hiring@example.com', role: 'Employer' });
    backend.addJob(employer, { title: 'Older' });
    const newer = backend.addJob(employer, { title: 'Newer', workMode: 'Remote' });

    const page = await searchJobs({ q: '', location: '', workMode: null, employmentType: null }, 1);

    expect(page).toEqual({
      items: [
        {
          id: newer.id,
          employerId: employer.id,
          title: 'Newer',
          companyName: 'Acme Corporation',
          description: newer.description,
          location: 'Berlin, Germany',
          workMode: 'Remote',
          employmentType: 'Full-time',
          status: 'Published',
          createdAt: newer.createdAt,
          updatedAt: newer.updatedAt,
        },
        expect.objectContaining({ title: 'Older' }) as unknown,
      ],
      page: 1,
      pageSize: 10,
      total: 2,
    });
  });

  it('rejects malformed list responses with a generic message', async () => {
    const backend = installFakeBackend();
    backend.respondWith('GET /api/jobs', () =>
      jsonResponse(200, {
        items: [{ id: 1, title: 'No other fields' }],
        page: 1,
        page_size: 10,
        total: 1,
      }),
    );

    await expect(
      searchJobs({ q: '', location: '', workMode: null, employmentType: null }, 1),
    ).rejects.toEqual(new ApiError(200, UNEXPECTED_ERROR_MESSAGE));
  });

  it('creates a job with the API field names and the bearer token', async () => {
    const { backend, accessToken } = setUpEmployer();

    const job = await createJob(DETAILS, accessToken);

    expect(job).toMatchObject({ ...DETAILS, status: 'Published' });
    const [request] = backend.requestsTo('POST /api/jobs');
    expect(request?.authorization).toBe(`Bearer ${accessToken}`);
    expect(request?.body).toEqual({
      title: 'Backend Developer',
      company_name: 'Acme Corporation',
      description: 'Build and operate the APIs behind our recruitment platform.',
      location: 'Berlin, Germany',
      work_mode: 'Hybrid',
      employment_type: 'Full-time',
    });
  });

  it('sends only the changed fields when updating a job', async () => {
    const { backend, employer, accessToken } = setUpEmployer();
    const existing = backend.addJob(employer);

    const job = await updateJob(
      existing.id,
      { status: 'Closed', companyName: 'Acme' },
      accessToken,
    );

    expect(job).toMatchObject({ id: existing.id, status: 'Closed', companyName: 'Acme' });
    expect(backend.requestsTo(`PATCH /api/jobs/${String(existing.id)}`)[0]?.body).toEqual({
      status: 'Closed',
      company_name: 'Acme',
    });
  });

  it('fetches a job with or without an access token', async () => {
    const { backend, employer, accessToken } = setUpEmployer();
    const job = backend.addJob(employer, { status: 'Closed' });
    const path = `GET /api/jobs/${String(job.id)}`;

    await expect(fetchJob(job.id)).rejects.toMatchObject({ status: 404 });
    await expect(fetchJob(job.id, { accessToken })).resolves.toMatchObject({ status: 'Closed' });
    expect(backend.requestsTo(path).map(({ authorization }) => authorization)).toEqual([
      null,
      `Bearer ${accessToken}`,
    ]);
  });

  it("lists the employer's own jobs page by page", async () => {
    const { backend, employer, accessToken } = setUpEmployer();
    backend.addJob(employer, { status: 'Closed' });

    const page = await fetchEmployerJobs(3, accessToken);

    expect(page).toMatchObject({ items: [], page: 3, pageSize: 10, total: 1 });
    expect(
      Object.fromEntries(backend.requestsTo('GET /api/employer/jobs')[0]?.query ?? []),
    ).toEqual({ page: '3', page_size: '10' });
  });

  it('maps validation errors to the form field names', async () => {
    const { accessToken } = setUpEmployer();

    const error: unknown = await createJob({ ...DETAILS, companyName: 'A' }, accessToken).catch(
      (rejection: unknown) => rejection,
    );

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).message).toBe(VALIDATION_ERROR_MESSAGE);
    expect(jobFieldErrors((error as ApiError).fieldErrors)).toEqual({
      companyName: 'String should have between 2 and 100 characters',
    });
    expect(jobFieldErrors({ work_mode: 'Invalid', unknown: 'Ignored' })).toEqual({
      workMode: 'Invalid',
    });
  });
});
