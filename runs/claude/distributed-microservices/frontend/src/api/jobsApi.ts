import {
  JOB_STATUSES,
  type Job,
  type JobChanges,
  type JobDetails,
  type JobSearch,
  isEmploymentType,
  isWorkMode,
} from '../types/jobs';
import type { Page } from '../types/pagination';
import { isOneOf } from '../utils/isOneOf';
import { isRecord } from '../utils/isRecord';
import {
  ApiError,
  type ApiResponse,
  INVALID_INPUT_MESSAGE,
  type RequestContext,
  SERVER_ERROR_MESSAGE,
  SESSION_INVALID_MESSAGE,
  apiRequest,
} from './httpClient';
import {
  errorDetail,
  expectItem,
  expectPage,
  invalidFormFields,
  isTimestamp,
  pageQuery,
} from './responses';

export const JOB_NOT_FOUND_MESSAGE = 'This job doesn’t exist or is no longer available.';
export const NOT_EMPLOYER_MESSAGE = 'Only employer accounts can manage job postings.';
export const NOT_OWNER_MESSAGE = 'You can only change your own job postings.';
export const INVALID_SEARCH_MESSAGE =
  'These search criteria can’t be used. Change or clear the search and try again.';

/** API field names of the job form, mapped to the frontend's names. */
const FIELD_NAMES: Record<string, keyof JobChanges> = {
  title: 'title',
  company_name: 'companyName',
  description: 'description',
  location: 'location',
  work_mode: 'workMode',
  employment_type: 'employmentType',
  status: 'status',
};

/** `GET /api/jobs`: published jobs matching the criteria, newest first. */
export async function searchJobs(search: JobSearch, signal?: AbortSignal): Promise<Page<Job>> {
  const response = await apiRequest(`/jobs${searchQuery(search)}`, { signal });
  if (response.status === 422) {
    throw new ApiError(INVALID_SEARCH_MESSAGE, 422);
  }
  return expectPage(response, parseJob, failure);
}

/** `GET /api/jobs/{id}`: a published job, or a closed one when it belongs to the employer. */
export async function fetchJob(id: number, context: RequestContext = {}): Promise<Job> {
  const response = await apiRequest(`/jobs/${id}`, context);
  if (response.status === 200) {
    return expectItem(response, parseJob);
  }
  throw failure(response);
}

/** `GET /api/employer/jobs`: the signed-in employer's jobs, published and closed. */
export async function fetchEmployerJobs(page: number, context: RequestContext): Promise<Page<Job>> {
  const response = await apiRequest(`/employer/jobs${pageQuery(page)}`, context);
  return expectPage(response, parseJob, failure);
}

/** `POST /api/jobs`: publishes a new job. */
export async function createJob(
  details: JobDetails,
  accessToken: string | undefined,
): Promise<Job> {
  const response = await apiRequest('/jobs', {
    method: 'POST',
    body: toApiFields(details),
    accessToken,
  });
  if (response.status === 201) {
    return expectItem(response, parseJob);
  }
  throw failure(response);
}

/** `PATCH /api/jobs/{id}`: changes some fields of the employer's own job, e.g. its status. */
export async function updateJob(
  id: number,
  changes: JobChanges,
  accessToken: string | undefined,
): Promise<Job> {
  const response = await apiRequest(`/jobs/${id}`, {
    method: 'PATCH',
    body: toApiFields(changes),
    accessToken,
  });
  if (response.status === 200) {
    return expectItem(response, parseJob);
  }
  throw failure(response);
}

/** Query string for a search; empty criteria and the first page are left out. */
export function searchQuery({
  query,
  location,
  workMode,
  employmentType,
  page,
}: JobSearch): string {
  const params = new URLSearchParams();
  if (query.trim()) {
    params.set('q', query.trim());
  }
  if (location.trim()) {
    params.set('location', location.trim());
  }
  if (workMode) {
    params.set('work_mode', workMode);
  }
  if (employmentType) {
    params.set('employment_type', employmentType);
  }
  if (page > 1) {
    params.set('page', String(page));
  }
  const encoded = params.toString();
  return encoded ? `?${encoded}` : '';
}

export function parseJob(value: unknown): Job | null {
  if (
    !isRecord(value) ||
    typeof value.id !== 'number' ||
    typeof value.employer_id !== 'number' ||
    typeof value.title !== 'string' ||
    typeof value.company_name !== 'string' ||
    typeof value.description !== 'string' ||
    typeof value.location !== 'string' ||
    !isWorkMode(value.work_mode) ||
    !isEmploymentType(value.employment_type) ||
    !isOneOf(JOB_STATUSES, value.status) ||
    !isTimestamp(value.created_at) ||
    !isTimestamp(value.updated_at)
  ) {
    return null;
  }
  return {
    id: value.id,
    employerId: value.employer_id,
    title: value.title,
    companyName: value.company_name,
    description: value.description,
    location: value.location,
    workMode: value.work_mode,
    employmentType: value.employment_type,
    status: value.status,
    createdAt: value.created_at,
    updatedAt: value.updated_at,
  };
}

function toApiFields(changes: JobChanges): Record<string, string> {
  const body: Record<string, string> = {};
  for (const [apiName, name] of Object.entries(FIELD_NAMES)) {
    const value = changes[name];
    if (value !== undefined) {
      body[apiName] = value;
    }
  }
  return body;
}

/** Maps a failed response to an error with a user-facing message. */
function failure({ status, body }: ApiResponse): ApiError {
  switch (status) {
    case 401:
      return new ApiError(SESSION_INVALID_MESSAGE, 401);
    case 403:
      // The two reasons are told apart by the API's documented message (README "Job postings").
      return new ApiError(
        errorDetail(body) === NOT_OWNER_MESSAGE ? NOT_OWNER_MESSAGE : NOT_EMPLOYER_MESSAGE,
        403,
      );
    case 404:
      return new ApiError(JOB_NOT_FOUND_MESSAGE, 404);
    case 422:
      return new ApiError(INVALID_INPUT_MESSAGE, 422, {
        invalidFields: invalidFormFields(body, FIELD_NAMES),
      });
    default:
      return new ApiError(SERVER_ERROR_MESSAGE, status);
  }
}
