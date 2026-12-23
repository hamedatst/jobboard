import {
  APPLICATION_STATUSES,
  type Applicant,
  type Application,
  type ApplicationStatus,
  type ApplicationSubmission,
  type CandidateApplication,
} from '../types/applications';
import { JOB_STATUSES } from '../types/jobs';
import type { Page } from '../types/pagination';
import { isRecord } from '../utils/isRecord';
import { SESSION_INVALID_MESSAGE } from './authApi';
import {
  ApiError,
  type ApiResponse,
  SERVER_ERROR_MESSAGE,
  apiRequest,
  invalidFieldsOf,
} from './httpClient';
import { JOB_NOT_FOUND_MESSAGE, type RequestContext } from './jobsApi';
import { isOneOf, isTimestamp, parsePage } from './parse';

export const ALREADY_APPLIED_MESSAGE = 'You have already applied for this job.';
export const JOB_CLOSED_MESSAGE = 'This job is closed and no longer accepts applications.';
export const NOT_CANDIDATE_MESSAGE =
  'Only candidate accounts can apply for jobs and track applications.';
export const NOT_EMPLOYER_MESSAGE = 'Only employer accounts can review applications.';
export const NOT_JOB_OWNER_MESSAGE = 'You can only review applications to your own job postings.';
export const APPLICATION_NOT_FOUND_MESSAGE = 'This application no longer exists.';
export const INVALID_APPLICATION_MESSAGE =
  'Some details are missing or invalid. Check the highlighted fields.';
export const INVALID_STATUS_MESSAGE = 'Choose Submitted, Reviewed or Rejected as the status.';

/** API field names of the application form, mapped to the frontend's names. */
const FIELD_NAMES: Record<string, keyof ApplicationSubmission> = {
  cover_letter: 'coverLetter',
  resume_url: 'resumeUrl',
};

export type ApplicationConflict = 'already-applied' | 'job-closed';

/** HTTP 409 on submission: the candidate has already applied, or the job has been closed. */
export class ApplicationConflictError extends ApiError {
  readonly conflict: ApplicationConflict;

  constructor(conflict: ApplicationConflict) {
    super(conflict === 'already-applied' ? ALREADY_APPLIED_MESSAGE : JOB_CLOSED_MESSAGE, 409);
    this.name = 'ApplicationConflictError';
    this.conflict = conflict;
  }
}

/** `POST /api/jobs/{id}/applications`: the signed-in candidate applies for a job. */
export async function submitApplication(
  jobId: number,
  { coverLetter, resumeUrl }: ApplicationSubmission,
  accessToken: string | undefined,
): Promise<Application> {
  const response = await apiRequest(`/jobs/${jobId}/applications`, {
    method: 'POST',
    body: { cover_letter: coverLetter, resume_url: resumeUrl },
    accessToken,
  });
  if (response.status === 201) {
    return expectItem(response, parseApplication);
  }
  if (response.status === 409) {
    const closed = isRecord(response.body) && response.body.code === 'job_closed';
    throw new ApplicationConflictError(closed ? 'job-closed' : 'already-applied');
  }
  throw failure(response, {
    403: NOT_CANDIDATE_MESSAGE,
    404: JOB_NOT_FOUND_MESSAGE,
    422: INVALID_APPLICATION_MESSAGE,
  });
}

/** `GET /api/me/applications`: the signed-in candidate's applications, newest first. */
export async function fetchMyApplications(
  page: number,
  context: RequestContext,
): Promise<Page<CandidateApplication>> {
  const query = page > 1 ? `?page=${page}` : '';
  const response = await apiRequest(`/me/applications${query}`, context);
  return expectPage(response, parseCandidateApplication, { 403: NOT_CANDIDATE_MESSAGE });
}

/** The signed-in candidate's application to one job, or `null` if they have not applied. */
export async function findMyApplication(
  jobId: number,
  context: RequestContext,
): Promise<CandidateApplication | null> {
  const response = await apiRequest(`/me/applications?job_id=${jobId}`, context);
  const page = expectPage(response, parseCandidateApplication, { 403: NOT_CANDIDATE_MESSAGE });
  return page.items[0] ?? null;
}

/** `GET /api/jobs/{id}/applications`: the applicants of one of the employer's jobs. */
export async function fetchJobApplicants(
  jobId: number,
  page: number,
  context: RequestContext,
): Promise<Page<Applicant>> {
  const query = page > 1 ? `?page=${page}` : '';
  const response = await apiRequest(`/jobs/${jobId}/applications${query}`, context);
  return expectPage(response, parseApplicant, {
    403: permissionMessage(response.body),
    404: JOB_NOT_FOUND_MESSAGE,
  });
}

/** `PATCH /api/applications/{id}/status`: the job's employer changes an application's status. */
export async function updateApplicationStatus(
  id: number,
  status: ApplicationStatus,
  accessToken: string | undefined,
): Promise<Application> {
  const response = await apiRequest(`/applications/${id}/status`, {
    method: 'PATCH',
    body: { status },
    accessToken,
  });
  if (response.status === 200) {
    return expectItem(response, parseApplication);
  }
  throw failure(response, {
    403: permissionMessage(response.body),
    404: APPLICATION_NOT_FOUND_MESSAGE,
    422: INVALID_STATUS_MESSAGE,
  });
}

export function parseApplication(value: unknown): Application | null {
  if (
    !isRecord(value) ||
    typeof value.id !== 'number' ||
    typeof value.job_id !== 'number' ||
    typeof value.candidate_id !== 'number' ||
    typeof value.cover_letter !== 'string' ||
    !(value.resume_url === null || typeof value.resume_url === 'string') ||
    !isOneOf(APPLICATION_STATUSES, value.status) ||
    !isTimestamp(value.created_at) ||
    !isTimestamp(value.updated_at)
  ) {
    return null;
  }
  return {
    id: value.id,
    jobId: value.job_id,
    candidateId: value.candidate_id,
    coverLetter: value.cover_letter,
    resumeUrl: value.resume_url,
    status: value.status,
    createdAt: value.created_at,
    updatedAt: value.updated_at,
  };
}

function parseCandidateApplication(value: unknown): CandidateApplication | null {
  const application = parseApplication(value);
  if (
    !application ||
    !isRecord(value) ||
    typeof value.job_title !== 'string' ||
    typeof value.company_name !== 'string' ||
    !isOneOf(JOB_STATUSES, value.job_status)
  ) {
    return null;
  }
  return {
    ...application,
    jobTitle: value.job_title,
    companyName: value.company_name,
    jobStatus: value.job_status,
  };
}

function parseApplicant(value: unknown): Applicant | null {
  const application = parseApplication(value);
  if (
    !application ||
    !isRecord(value) ||
    !(value.candidate_email === null || typeof value.candidate_email === 'string')
  ) {
    return null;
  }
  return { ...application, candidateEmail: value.candidate_email };
}

/** The API's reason for an HTTP 403 on the employer endpoints. */
function permissionMessage(body: unknown): string {
  return isRecord(body) && body.detail === NOT_EMPLOYER_MESSAGE
    ? NOT_EMPLOYER_MESSAGE
    : NOT_JOB_OWNER_MESSAGE;
}

function expectItem<T>(response: ApiResponse, parse: (value: unknown) => T | null): T {
  const item = parse(response.body);
  if (item === null) {
    throw new ApiError(SERVER_ERROR_MESSAGE, response.status);
  }
  return item;
}

function expectPage<T>(
  response: ApiResponse,
  parseItem: (value: unknown) => T | null,
  messages: FailureMessages,
): Page<T> {
  if (response.status !== 200) {
    throw failure(response, messages);
  }
  const page = parsePage(response.body, parseItem);
  if (!page) {
    throw new ApiError(SERVER_ERROR_MESSAGE, response.status);
  }
  return page;
}

/** User-facing messages for the statuses an endpoint can answer with. */
type FailureMessages = Partial<Record<403 | 404 | 422, string>>;

/** Maps a failed response to an error with a user-facing message. */
function failure({ status, body }: ApiResponse, messages: FailureMessages): ApiError {
  if (status === 401) {
    return new ApiError(SESSION_INVALID_MESSAGE, 401);
  }
  if (status === 403 || status === 404 || status === 422) {
    const message = messages[status];
    if (message !== undefined) {
      const invalidFields = invalidFieldsOf(body).flatMap((field) => {
        const name = FIELD_NAMES[field];
        return name ? [name] : [];
      });
      return new ApiError(message, status, { invalidFields });
    }
  }
  return new ApiError(SERVER_ERROR_MESSAGE, status);
}
