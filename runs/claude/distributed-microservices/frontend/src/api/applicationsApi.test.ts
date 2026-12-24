import { describe, expect, it } from 'vitest';

import {
  COVER_LETTER,
  RESUME_URL,
  apiApplicant,
  apiApplication,
  apiCandidateApplication,
  applicationPage,
} from '../test/applicationFixtures';
import { callsTo, jsonBody, jsonResponse, mockApi } from '../test/fetchMocks';
import {
  ALREADY_APPLIED_MESSAGE,
  APPLICATION_NOT_FOUND_MESSAGE,
  ApplicationConflictError,
  INVALID_APPLICATION_MESSAGE,
  INVALID_STATUS_MESSAGE,
  JOB_CLOSED_MESSAGE,
  NOT_CANDIDATE_MESSAGE,
  NOT_EMPLOYER_MESSAGE,
  NOT_JOB_OWNER_MESSAGE,
  fetchJobApplicants,
  fetchMyApplications,
  findMyApplication,
  parseApplication,
  submitApplication,
  updateApplicationStatus,
} from './applicationsApi';
import { SESSION_INVALID_MESSAGE } from './httpClient';
import { ApiError, SERVER_ERROR_MESSAGE } from './httpClient';
import { JOB_NOT_FOUND_MESSAGE } from './jobsApi';

const APPLICATION = {
  id: 31,
  jobId: 7,
  candidateId: 1,
  coverLetter: COVER_LETTER,
  resumeUrl: RESUME_URL,
  status: 'Submitted',
  createdAt: '2026-05-06T10:00:00+00:00',
  updatedAt: '2026-05-06T10:00:00+00:00',
} as const;

async function rejection(promise: Promise<unknown>): Promise<ApiError> {
  const error: unknown = await promise.catch((caught: unknown) => caught);
  if (!(error instanceof ApiError)) {
    throw new Error('Expected an ApiError');
  }
  return error;
}

describe('submitApplication', () => {
  it('sends the cover letter and résumé link with the access token', async () => {
    const fetchMock = mockApi({
      'POST /api/jobs/7/applications': () => jsonResponse(201, apiApplication()),
    });

    await expect(
      submitApplication(7, { coverLetter: COVER_LETTER, resumeUrl: null }, 'token'),
    ).resolves.toEqual(APPLICATION);

    const [request] = callsTo(fetchMock, 'POST /api/jobs/7/applications');
    expect(jsonBody(request)).toEqual({ cover_letter: COVER_LETTER, resume_url: null });
    expect(new Headers(request?.headers).get('Authorization')).toBe('Bearer token');
  });

  it.each([
    ['duplicate_application', 'already-applied', ALREADY_APPLIED_MESSAGE],
    ['job_closed', 'job-closed', JOB_CLOSED_MESSAGE],
    [undefined, 'already-applied', ALREADY_APPLIED_MESSAGE],
  ])('reports the %s conflict', async (code, conflict, message) => {
    mockApi({
      'POST /api/jobs/7/applications': () => jsonResponse(409, { detail: 'Conflict', code }),
    });

    const error = await rejection(
      submitApplication(7, { coverLetter: COVER_LETTER, resumeUrl: null }, 'token'),
    );

    expect(error).toBeInstanceOf(ApplicationConflictError);
    expect(error).toMatchObject({ status: 409, conflict, message });
  });

  it('maps rejected fields to the form fields', async () => {
    mockApi({
      'POST /api/jobs/7/applications': () =>
        jsonResponse(422, {
          detail: [
            { loc: ['body', 'cover_letter'], msg: 'too short', type: 'string_too_short' },
            { loc: ['body', 'resume_url'], msg: 'bad url', type: 'value_error' },
            { loc: ['path', 'job_id'], msg: 'bad id', type: 'int_parsing' },
          ],
        }),
    });

    const error = await rejection(
      submitApplication(7, { coverLetter: 'short', resumeUrl: 'x' }, 'token'),
    );

    expect(error.status).toBe(422);
    expect(error.message).toBe(INVALID_APPLICATION_MESSAGE);
    expect(error.invalidFields).toEqual(['coverLetter', 'resumeUrl']);
  });

  it.each([
    [401, SESSION_INVALID_MESSAGE],
    [403, NOT_CANDIDATE_MESSAGE],
    [404, JOB_NOT_FOUND_MESSAGE],
    [500, SERVER_ERROR_MESSAGE],
  ])('turns HTTP %i into a readable message', async (status, message) => {
    mockApi({
      'POST /api/jobs/7/applications': () => jsonResponse(status, { detail: 'internal detail' }),
    });

    const error = await rejection(
      submitApplication(7, { coverLetter: COVER_LETTER, resumeUrl: null }, 'token'),
    );

    expect(error).toMatchObject({ status, message });
  });

  it('rejects an unexpected success body', async () => {
    mockApi({ 'POST /api/jobs/7/applications': () => jsonResponse(201, { id: 'x' }) });

    const error = await rejection(
      submitApplication(7, { coverLetter: COVER_LETTER, resumeUrl: null }, 'token'),
    );

    expect(error.message).toBe(SERVER_ERROR_MESSAGE);
  });
});

describe('candidate application lists', () => {
  it('loads a page of the candidate’s applications with their jobs', async () => {
    const fetchMock = mockApi({
      'GET /api/me/applications': applicationPage([apiCandidateApplication()], {
        page: 2,
        total: 11,
      }),
    });

    const page = await fetchMyApplications(2, { accessToken: 'token' });

    expect(page).toEqual({
      items: [
        {
          ...APPLICATION,
          jobTitle: 'Backend Engineer',
          companyName: 'Acme Corp',
          jobStatus: 'Published',
        },
      ],
      page: 2,
      pageSize: 10,
      total: 11,
    });
    const [request] = callsTo(fetchMock, 'GET /api/me/applications');
    expect(request?.query.get('page')).toBe('2');
  });

  it('finds the application to one job, or none', async () => {
    let items = [apiCandidateApplication()];
    const fetchMock = mockApi({
      'GET /api/me/applications': () =>
        jsonResponse(200, { items, page: 1, page_size: 10, total: items.length }),
    });

    await expect(findMyApplication(7, { accessToken: 'token' })).resolves.toMatchObject({
      id: 31,
      jobId: 7,
    });
    items = [];
    await expect(findMyApplication(7, { accessToken: 'token' })).resolves.toBeNull();
    expect(callsTo(fetchMock, 'GET /api/me/applications')[0]?.query.get('job_id')).toBe('7');
  });

  it('rejects malformed list items', async () => {
    mockApi({
      'GET /api/me/applications': applicationPage([
        apiCandidateApplication({ job_status: 'Archived' }),
      ]),
    });

    const error = await rejection(fetchMyApplications(1, { accessToken: 'token' }));

    expect(error.message).toBe(SERVER_ERROR_MESSAGE);
  });

  it('explains that only candidates have applications', async () => {
    mockApi({ 'GET /api/me/applications': () => jsonResponse(403, { detail: 'nope' }) });

    const error = await rejection(fetchMyApplications(1, { accessToken: 'token' }));

    expect(error).toMatchObject({ status: 403, message: NOT_CANDIDATE_MESSAGE });
  });
});

describe('employer applicant lists and reviews', () => {
  it('loads a job’s applicants, including those without a replicated email', async () => {
    const fetchMock = mockApi({
      'GET /api/jobs/7/applications': applicationPage([
        apiApplicant(),
        apiApplicant({ id: 32, candidate_email: null }),
      ]),
    });

    const page = await fetchJobApplicants(7, 1, { accessToken: 'token' });

    expect(page.items.map((item) => item.candidateEmail)).toEqual(['ada@example.com', null]);
    expect(callsTo(fetchMock, 'GET /api/jobs/7/applications')[0]?.query.has('page')).toBe(false);
  });

  it.each([
    [{ detail: NOT_EMPLOYER_MESSAGE }, NOT_EMPLOYER_MESSAGE],
    [{ detail: NOT_JOB_OWNER_MESSAGE }, NOT_JOB_OWNER_MESSAGE],
    [{ detail: 'something else' }, NOT_JOB_OWNER_MESSAGE],
  ])('explains a refused applicant list (%j)', async (body, message) => {
    mockApi({ 'GET /api/jobs/7/applications': () => jsonResponse(403, body) });

    const error = await rejection(fetchJobApplicants(7, 1, { accessToken: 'token' }));

    expect(error).toMatchObject({ status: 403, message });
  });

  it('updates an application status', async () => {
    const fetchMock = mockApi({
      'PATCH /api/applications/31/status': () =>
        jsonResponse(200, apiApplication({ status: 'Reviewed' })),
    });

    await expect(updateApplicationStatus(31, 'Reviewed', 'token')).resolves.toMatchObject({
      id: 31,
      status: 'Reviewed',
    });
    const [request] = callsTo(fetchMock, 'PATCH /api/applications/31/status');
    expect(jsonBody(request)).toEqual({ status: 'Reviewed' });
    expect(new Headers(request?.headers).get('Authorization')).toBe('Bearer token');
  });

  it.each([
    [403, { detail: NOT_JOB_OWNER_MESSAGE }, NOT_JOB_OWNER_MESSAGE],
    [404, { detail: 'Application not found.' }, APPLICATION_NOT_FOUND_MESSAGE],
    [422, { detail: [] }, INVALID_STATUS_MESSAGE],
    [401, null, SESSION_INVALID_MESSAGE],
  ])('explains a failed status update (HTTP %i)', async (status, body, message) => {
    mockApi({ 'PATCH /api/applications/31/status': () => jsonResponse(status, body) });

    const error = await rejection(updateApplicationStatus(31, 'Rejected', 'token'));

    expect(error).toMatchObject({ status, message });
  });
});

describe('parseApplication', () => {
  it.each([
    ['an unknown status', { status: 'Accepted' }],
    ['a missing cover letter', { cover_letter: undefined }],
    ['a non-string résumé link', { resume_url: 5 }],
    ['an invalid timestamp', { created_at: 'yesterday' }],
  ])('rejects %s', (_, overrides) => {
    expect(parseApplication({ ...apiApplication(), ...overrides })).toBeNull();
  });
});
