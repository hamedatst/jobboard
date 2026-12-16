import { describe, expect, it } from 'vitest';
import {
  applicantPayload,
  applicationResponse,
  candidateApplicationPayload,
  COVER_LETTER,
  listResponse,
} from '../test/applications';
import { errorResponse } from '../test/auth';
import { jsonResponse, mockFetch, recordedRequest } from '../test/http';
import {
  fetchJobApplicants,
  fetchMyApplications,
  submitApplication,
  updateApplicationStatus,
} from './applications';
import { ApiError, UnexpectedResponseError } from './client';

describe('application API', () => {
  it('submits an application with the API field names', async () => {
    const fetchMock = mockFetch(applicationResponse({}, 201));

    const application = await submitApplication('token-1', 3, {
      coverLetter: COVER_LETTER,
      resumeUrl: null,
    });

    const request = recordedRequest(fetchMock, 0);
    expect(request).toMatchObject({ method: 'POST', url: '/api/jobs/3/applications' });
    expect(request.headers.get('Authorization')).toBe('Bearer token-1');
    expect(request.json).toEqual({ cover_letter: COVER_LETTER, resume_url: null });
    expect(application).toEqual({
      id: 5,
      jobId: 1,
      candidateId: 1,
      coverLetter: COVER_LETTER,
      resumeUrl: null,
      status: 'Submitted',
      createdAt: '2026-12-10T10:00:00Z',
      updatedAt: '2026-12-10T10:00:00Z',
    });
  });

  it('passes on duplicate and closed-job conflicts', async () => {
    mockFetch(errorResponse(409));

    await expect(
      submitApplication('token-1', 3, { coverLetter: COVER_LETTER, resumeUrl: null }),
    ).rejects.toMatchObject({ status: 409 });
  });

  it('lists the candidate’s applications with their jobs', async () => {
    const fetchMock = mockFetch(
      listResponse([candidateApplicationPayload({ job_status: 'Closed' })], { page: 2, total: 11 }),
    );

    const page = await fetchMyApplications('token-1', 2);

    expect(recordedRequest(fetchMock, 0).url).toBe('/api/me/applications?page=2&page_size=10');
    expect(page).toMatchObject({ page: 2, pageSize: 10, total: 11 });
    expect(page.items[0]).toMatchObject({
      jobTitle: 'Backend Engineer',
      jobCompanyName: 'Acme Corp',
      jobStatus: 'Closed',
      status: 'Submitted',
    });
  });

  it('lists the applicants of a job with their email addresses', async () => {
    const fetchMock = mockFetch(
      listResponse([applicantPayload({ resume_url: 'https://example.com/cv.pdf' })]),
    );

    const page = await fetchJobApplicants('token-1', 4, 1);

    const request = recordedRequest(fetchMock, 0);
    expect(request.url).toBe('/api/jobs/4/applications?page=1&page_size=10');
    expect(request.headers.get('Authorization')).toBe('Bearer token-1');
    expect(page.items[0]).toMatchObject({
      candidateEmail: 'candidate@example.com',
      resumeUrl: 'https://example.com/cv.pdf',
    });
  });

  it('updates a status', async () => {
    const fetchMock = mockFetch(applicationResponse({ status: 'Reviewed' }));

    const updated = await updateApplicationStatus('token-1', 5, 'Reviewed');

    expect(recordedRequest(fetchMock, 0)).toMatchObject({
      method: 'PATCH',
      url: '/api/applications/5/status',
      json: { status: 'Reviewed' },
    });
    expect(updated.status).toBe('Reviewed');
  });

  it.each([
    ['an unknown status', { items: [applicantPayload({ status: 'Accepted' })] }],
    ['a missing email', { items: [{ ...applicantPayload(), candidate_email: null }] }],
    ['a missing items array', {}],
  ])('rejects an applicant list with %s', async (_name, body) => {
    mockFetch(jsonResponse(200, { page: 1, page_size: 10, total: 1, ...body }));

    await expect(fetchJobApplicants('token-1', 4, 1)).rejects.toBeInstanceOf(
      UnexpectedResponseError,
    );
  });

  it('passes on permission errors', async () => {
    mockFetch(errorResponse(403));

    await expect(updateApplicationStatus('token-1', 5, 'Rejected')).rejects.toBeInstanceOf(
      ApiError,
    );
  });
});
