import { describe, expect, it } from 'vitest';

import {
  DUPLICATE_APPLICATION_DETAIL,
  installFakeBackend,
  INVALID_RESUME_URL_DETAIL,
  JOB_CLOSED_DETAIL,
  jsonResponse,
  SAMPLE_COVER_LETTER,
} from '../test/fakeBackend';
import {
  applicationFieldErrors,
  fetchJobApplicants,
  fetchMyApplications,
  submitApplication,
  updateApplicationStatus,
} from './applications';
import { ApiError, UNEXPECTED_ERROR_MESSAGE, VALIDATION_ERROR_MESSAGE } from './client';

function setUp() {
  const backend = installFakeBackend();
  const employer = backend.addAccount({ email: 'hiring@example.com', role: 'Employer' });
  const candidate = backend.addAccount({ email: 'ada@example.com', role: 'Candidate' });
  const job = backend.addJob(employer, { title: 'Backend Developer', companyName: 'Acme' });
  return {
    backend,
    employer,
    candidate,
    job,
    employerToken: backend.issueToken(employer),
    candidateToken: backend.issueToken(candidate),
  };
}

describe('application API', () => {
  it('submits the cover letter and résumé URL with the API field names', async () => {
    const { backend, job, candidate, candidateToken } = setUp();

    const application = await submitApplication(
      job.id,
      { coverLetter: SAMPLE_COVER_LETTER, resumeUrl: 'https://example.com/cv.pdf' },
      candidateToken,
    );

    const [request] = backend.requestsTo(`POST /api/jobs/${String(job.id)}/applications`);
    expect(request?.body).toEqual({
      cover_letter: SAMPLE_COVER_LETTER,
      resume_url: 'https://example.com/cv.pdf',
    });
    expect(request?.authorization).toBe(`Bearer ${candidateToken}`);
    expect(application).toEqual({
      id: 1,
      jobId: job.id,
      candidateId: candidate.id,
      coverLetter: SAMPLE_COVER_LETTER,
      resumeUrl: 'https://example.com/cv.pdf',
      status: 'Submitted',
      createdAt: '2026-12-10T09:00:00Z',
      updatedAt: '2026-12-10T09:00:00Z',
    });
  });

  it('sends null for a missing résumé URL and decodes it', async () => {
    const { backend, job, candidateToken } = setUp();

    const application = await submitApplication(
      job.id,
      { coverLetter: SAMPLE_COVER_LETTER, resumeUrl: null },
      candidateToken,
    );

    expect(backend.requests.at(-1)?.body).toEqual({
      cover_letter: SAMPLE_COVER_LETTER,
      resume_url: null,
    });
    expect(application.resumeUrl).toBeNull();
  });

  it.each([
    ['a duplicate', DUPLICATE_APPLICATION_DETAIL, false],
    ['a closed job', JOB_CLOSED_DETAIL, true],
  ])('reports %s with the message of the API (409)', async (_, detail, closeJob) => {
    const { backend, job, candidate, candidateToken } = setUp();
    if (closeJob) {
      job.status = 'Closed';
    } else {
      backend.addApplication(job, candidate);
    }

    const submission = submitApplication(
      job.id,
      { coverLetter: SAMPLE_COVER_LETTER, resumeUrl: null },
      candidateToken,
    );

    await expect(submission).rejects.toMatchObject({ status: 409, message: detail });
  });

  it('maps validation errors of the API to the form fields', async () => {
    const { job, candidateToken } = setUp();

    const error: unknown = await submitApplication(
      job.id,
      { coverLetter: SAMPLE_COVER_LETTER, resumeUrl: 'not-a-url' },
      candidateToken,
    ).catch((caught: unknown) => caught);

    if (!(error instanceof ApiError)) {
      throw new Error('Expected the submission to fail with an ApiError.');
    }
    expect(error).toMatchObject({ status: 422, message: VALIDATION_ERROR_MESSAGE });
    expect(applicationFieldErrors(error.fieldErrors)).toEqual({
      resumeUrl: INVALID_RESUME_URL_DETAIL,
    });
    expect(
      applicationFieldErrors({ cover_letter: 'Too short', email: 'Not an application field' }),
    ).toEqual({ coverLetter: 'Too short' });
  });

  it("lists the candidate's applications with the job details, optionally for one job", async () => {
    const { backend, job, employer, candidate, candidateToken } = setUp();
    const otherJob = backend.addJob(employer, { title: 'Frontend Developer', status: 'Closed' });
    backend.addApplication(job, candidate);
    backend.addApplication(otherJob, candidate, { status: 'Rejected' });

    const page = await fetchMyApplications(1, candidateToken);
    const filtered = await fetchMyApplications(1, candidateToken, { jobId: job.id });

    expect(
      Object.fromEntries(backend.requestsTo('GET /api/me/applications')[1]?.query ?? []),
    ).toEqual({ page: '1', page_size: '10', job_id: String(job.id) });
    expect(page.total).toBe(2);
    expect(
      page.items.map(({ jobTitle, companyName, jobStatus, status }) => [
        jobTitle,
        companyName,
        jobStatus,
        status,
      ]),
    ).toEqual([
      ['Frontend Developer', 'Acme Corporation', 'Closed', 'Rejected'],
      ['Backend Developer', 'Acme', 'Published', 'Submitted'],
    ]);
    expect(filtered.items.map((item) => item.jobId)).toEqual([job.id]);
  });

  it("lists a job's applicants with their email addresses", async () => {
    const { backend, job, candidate, employerToken } = setUp();
    backend.addApplication(job, candidate, { resumeUrl: null });

    const page = await fetchJobApplicants(job.id, 2, employerToken);

    const [request] = backend.requestsTo(`GET /api/jobs/${String(job.id)}/applications`);
    expect(Object.fromEntries(request?.query ?? [])).toEqual({ page: '2', page_size: '10' });
    expect(page).toMatchObject({ page: 2, total: 1, items: [] });

    const first = await fetchJobApplicants(job.id, 1, employerToken);
    expect(first.items).toEqual([
      expect.objectContaining({ candidateEmail: 'ada@example.com', resumeUrl: null }),
    ]);
  });

  it('updates the status of an application', async () => {
    const { backend, job, candidate, employerToken } = setUp();
    const stored = backend.addApplication(job, candidate);

    const updated = await updateApplicationStatus(stored.id, 'Reviewed', employerToken);

    const [request] = backend.requestsTo(`PATCH /api/applications/${String(stored.id)}/status`);
    expect(request?.body).toEqual({ status: 'Reviewed' });
    expect(updated).toMatchObject({ id: stored.id, status: 'Reviewed' });
    expect(updated.updatedAt).not.toBe(updated.createdAt);
  });

  it('refuses responses that do not match the contract', async () => {
    const { backend, candidateToken } = setUp();
    backend.respondWith('GET /api/me/applications', () =>
      jsonResponse(200, {
        items: [{ id: 1, status: 'Accepted' }],
        page: 1,
        page_size: 10,
        total: 1,
      }),
    );

    await expect(fetchMyApplications(1, candidateToken)).rejects.toMatchObject({
      message: UNEXPECTED_ERROR_MESSAGE,
    });
  });
});
