import {
  EMPLOYMENT_TYPES,
  JOB_STATUSES,
  WORK_MODES,
  type Job,
  type JobInput,
  type JobPage,
  type JobSearch,
  type JobStatus,
} from '../types/jobs';
import { requestJson } from './client';

/** Page size used by every job list in the interface (the API default). */
export const JOBS_PAGE_SIZE = 10;

interface JobPayload {
  id: number;
  employer_id: number;
  title: string;
  company_name: string;
  description: string;
  location: string;
  work_mode: Job['workMode'];
  employment_type: Job['employmentType'];
  status: JobStatus;
  created_at: string;
  updated_at: string;
}

interface JobPagePayload {
  items: JobPayload[];
  page: number;
  page_size: number;
  total: number;
}

function isOneOf<T extends string>(values: readonly T[], value: unknown): value is T {
  return typeof value === 'string' && (values as readonly string[]).includes(value);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isJobPayload(body: unknown): body is JobPayload {
  if (!isObject(body)) {
    return false;
  }
  const textFields = [
    'title',
    'company_name',
    'description',
    'location',
    'created_at',
    'updated_at',
  ];
  return (
    typeof body.id === 'number' &&
    typeof body.employer_id === 'number' &&
    textFields.every((field) => typeof body[field] === 'string') &&
    isOneOf(WORK_MODES, body.work_mode) &&
    isOneOf(EMPLOYMENT_TYPES, body.employment_type) &&
    isOneOf(JOB_STATUSES, body.status)
  );
}

function isJobPagePayload(body: unknown): body is JobPagePayload {
  return (
    isObject(body) &&
    Array.isArray(body.items) &&
    body.items.every(isJobPayload) &&
    typeof body.page === 'number' &&
    typeof body.page_size === 'number' &&
    typeof body.total === 'number'
  );
}

function toJob(payload: JobPayload): Job {
  return {
    id: payload.id,
    employerId: payload.employer_id,
    title: payload.title,
    companyName: payload.company_name,
    description: payload.description,
    location: payload.location,
    workMode: payload.work_mode,
    employmentType: payload.employment_type,
    status: payload.status,
    createdAt: payload.created_at,
    updatedAt: payload.updated_at,
  };
}

function toJobPage(payload: JobPagePayload): JobPage {
  return {
    items: payload.items.map(toJob),
    page: payload.page,
    pageSize: payload.page_size,
    total: payload.total,
  };
}

function toPayload(input: Partial<JobInput>): Record<string, string> {
  const payload: Record<string, string> = {};
  const names: Record<keyof JobInput, string> = {
    title: 'title',
    companyName: 'company_name',
    description: 'description',
    location: 'location',
    workMode: 'work_mode',
    employmentType: 'employment_type',
  };
  for (const [field, name] of Object.entries(names) as [keyof JobInput, string][]) {
    const value = input[field];
    if (value !== undefined) {
      payload[name] = value;
    }
  }
  return payload;
}

/** Query string for `GET /api/jobs`; parameters without a value are left out. */
export function jobSearchQuery(search: JobSearch): string {
  const params = new URLSearchParams();
  const query = search.query.trim();
  const location = search.location.trim();
  if (query) params.set('q', query);
  if (location) params.set('location', location);
  if (search.workMode) params.set('work_mode', search.workMode);
  if (search.employmentType) params.set('employment_type', search.employmentType);
  params.set('page', String(search.page));
  params.set('page_size', String(JOBS_PAGE_SIZE));
  return params.toString();
}

/** `GET /api/jobs`: published jobs matching the search, newest first. */
export async function searchJobs(search: JobSearch, signal?: AbortSignal): Promise<JobPage> {
  const page = await requestJson(`/api/jobs?${jobSearchQuery(search)}`, isJobPagePayload, {
    signal,
  });
  return toJobPage(page);
}

/**
 * `GET /api/jobs/{id}`. Published jobs are public; a closed job is returned only to its owner,
 * so pass the access token when logged in. Rejects with `ApiError` 404 otherwise.
 */
export async function fetchJob(
  jobId: number,
  { accessToken, signal }: { accessToken?: string | undefined; signal?: AbortSignal } = {},
): Promise<Job> {
  const body = await requestJson(`/api/jobs/${String(jobId)}`, isJobPayload, {
    ...(accessToken === undefined ? {} : { accessToken }),
    signal,
  });
  return toJob(body);
}

/** `GET /api/employer/jobs`: the logged-in employer's jobs, including closed ones. */
export async function fetchEmployerJobs(
  accessToken: string,
  page: number,
  signal?: AbortSignal,
): Promise<JobPage> {
  const query = new URLSearchParams({ page: String(page), page_size: String(JOBS_PAGE_SIZE) });
  const body = await requestJson(`/api/employer/jobs?${query.toString()}`, isJobPagePayload, {
    accessToken,
    signal,
  });
  return toJobPage(body);
}

/** `POST /api/jobs`: publishes a new job (HTTP 201). */
export async function createJob(accessToken: string, input: JobInput): Promise<Job> {
  const body = await requestJson('/api/jobs', isJobPayload, {
    method: 'POST',
    json: toPayload(input),
    accessToken,
  });
  return toJob(body);
}

/** `PATCH /api/jobs/{id}`: changes the given fields of an owned job. */
export async function updateJob(
  accessToken: string,
  jobId: number,
  changes: Partial<JobInput>,
): Promise<Job> {
  return patchJob(accessToken, jobId, toPayload(changes));
}

/** `PATCH /api/jobs/{id}` with a new status: closes or reopens an owned job. */
export async function setJobStatus(
  accessToken: string,
  jobId: number,
  status: JobStatus,
): Promise<Job> {
  return patchJob(accessToken, jobId, { status });
}

async function patchJob(
  accessToken: string,
  jobId: number,
  payload: Record<string, string>,
): Promise<Job> {
  const body = await requestJson(`/api/jobs/${String(jobId)}`, isJobPayload, {
    method: 'PATCH',
    json: payload,
    accessToken,
  });
  return toJob(body);
}
