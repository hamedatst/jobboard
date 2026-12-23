import {
  EMPLOYMENT_TYPES,
  type EmploymentType,
  JOB_STATUSES,
  type Job,
  type JobChanges,
  type JobDetails,
  type JobSearch,
  type JobStatus,
  type Page,
  WORK_MODES,
  type WorkMode,
} from '../types/jobs';
import { isRecord } from '../utils/isRecord';
import { SESSION_INVALID_MESSAGE } from './authApi';
import {
  ApiError,
  type ApiResponse,
  SERVER_ERROR_MESSAGE,
  apiRequest,
  invalidFieldsOf,
} from './httpClient';

export const JOB_NOT_FOUND_MESSAGE = 'This job doesn’t exist or is no longer available.';
export const NOT_EMPLOYER_MESSAGE = 'Only employer accounts can manage job postings.';
export const NOT_OWNER_MESSAGE = 'You can only change your own job postings.';
const INVALID_JOB_MESSAGE = 'Some details are missing or invalid. Check the highlighted fields.';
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

export interface RequestContext {
  /** Sent when the user is signed in; required by the employer endpoints. */
  accessToken?: string;
  signal?: AbortSignal;
}

/** `GET /api/jobs`: published jobs matching the criteria, newest first. */
export async function searchJobs(search: JobSearch, signal?: AbortSignal): Promise<Page<Job>> {
  const response = await apiRequest(`/jobs${searchQuery(search)}`, { signal });
  if (response.status === 422) {
    throw new ApiError(INVALID_SEARCH_MESSAGE, 422);
  }
  return expectPage(response);
}

/** `GET /api/jobs/{id}`: a published job, or a closed one when it belongs to the employer. */
export async function fetchJob(id: number, context: RequestContext = {}): Promise<Job> {
  const response = await apiRequest(`/jobs/${id}`, context);
  if (response.status === 200) {
    return expectJob(response);
  }
  throw failure(response);
}

/** `GET /api/employer/jobs`: the signed-in employer's jobs, published and closed. */
export async function fetchEmployerJobs(page: number, context: RequestContext): Promise<Page<Job>> {
  const query = page > 1 ? `?page=${page}` : '';
  const response = await apiRequest(`/employer/jobs${query}`, context);
  return expectPage(response);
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
    return expectJob(response);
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
    return expectJob(response);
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
    !isOneOf(WORK_MODES, value.work_mode) ||
    !isOneOf(EMPLOYMENT_TYPES, value.employment_type) ||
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

export function isWorkMode(value: unknown): value is WorkMode {
  return isOneOf(WORK_MODES, value);
}

export function isEmploymentType(value: unknown): value is EmploymentType {
  return isOneOf(EMPLOYMENT_TYPES, value);
}

export function isJobStatus(value: unknown): value is JobStatus {
  return isOneOf(JOB_STATUSES, value);
}

function isOneOf<T extends string>(options: readonly T[], value: unknown): value is T {
  return options.includes(value as T);
}

function isTimestamp(value: unknown): value is string {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value));
}

function parsePage(value: unknown): Page<Job> | null {
  if (
    !isRecord(value) ||
    !Array.isArray(value.items) ||
    typeof value.page !== 'number' ||
    typeof value.page_size !== 'number' ||
    typeof value.total !== 'number'
  ) {
    return null;
  }
  const items: Job[] = [];
  for (const item of value.items) {
    const job = parseJob(item);
    if (!job) {
      return null;
    }
    items.push(job);
  }
  return { items, page: value.page, pageSize: value.page_size, total: value.total };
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

function expectJob(response: ApiResponse): Job {
  const job = parseJob(response.body);
  if (!job) {
    throw new ApiError(SERVER_ERROR_MESSAGE, response.status);
  }
  return job;
}

function expectPage(response: ApiResponse): Page<Job> {
  if (response.status !== 200) {
    throw failure(response);
  }
  const page = parsePage(response.body);
  if (!page) {
    throw new ApiError(SERVER_ERROR_MESSAGE, response.status);
  }
  return page;
}

/** Maps a failed response to an error with a user-facing message. */
function failure({ status, body }: ApiResponse): ApiError {
  switch (status) {
    case 401:
      return new ApiError(SESSION_INVALID_MESSAGE, 401);
    case 403:
      return new ApiError(
        isRecord(body) && body.detail === NOT_OWNER_MESSAGE
          ? NOT_OWNER_MESSAGE
          : NOT_EMPLOYER_MESSAGE,
        403,
      );
    case 404:
      return new ApiError(JOB_NOT_FOUND_MESSAGE, 404);
    case 422: {
      const invalidFields = invalidFieldsOf(body).flatMap((field) => {
        const name = FIELD_NAMES[field];
        return name ? [name] : [];
      });
      return new ApiError(INVALID_JOB_MESSAGE, 422, { invalidFields });
    }
    default:
      return new ApiError(SERVER_ERROR_MESSAGE, status);
  }
}
