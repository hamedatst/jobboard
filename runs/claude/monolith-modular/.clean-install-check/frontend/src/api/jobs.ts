import {
  EMPLOYMENT_TYPES,
  JOB_STATUSES,
  WORK_MODES,
  type Job,
  type JobChanges,
  type JobDetails,
  type JobSearchFilters,
} from '../types/job';
import { PAGE_SIZE, type Page } from '../types/page';
import { apiRequest, type FieldErrors } from './client';
import { asObject, readNumber, readOneOf, readString } from './decode';
import { decodePage, pageParams } from './page';

type JobField = keyof Required<JobChanges>;

/** Each job field sent by the frontend, with its name in the API. */
const API_FIELDS: readonly (readonly [JobField, string])[] = [
  ['title', 'title'],
  ['companyName', 'company_name'],
  ['description', 'description'],
  ['location', 'location'],
  ['workMode', 'work_mode'],
  ['employmentType', 'employment_type'],
  ['status', 'status'],
];

function decodeJob(data: unknown): Job {
  const object = asObject(data);
  return {
    id: readNumber(object, 'id'),
    employerId: readNumber(object, 'employer_id'),
    title: readString(object, 'title'),
    companyName: readString(object, 'company_name'),
    description: readString(object, 'description'),
    location: readString(object, 'location'),
    workMode: readOneOf(object, 'work_mode', WORK_MODES),
    employmentType: readOneOf(object, 'employment_type', EMPLOYMENT_TYPES),
    status: readOneOf(object, 'status', JOB_STATUSES),
    createdAt: readString(object, 'created_at'),
    updatedAt: readString(object, 'updated_at'),
  };
}

function decodeJobPage(data: unknown): Page<Job> {
  return decodePage(data, decodeJob);
}

/** The request body for `changes`, with the API's field names. */
function toRequestBody(changes: JobChanges): Record<string, string> {
  const body: Record<string, string> = {};
  for (const [field, apiField] of API_FIELDS) {
    const value = changes[field];
    if (value !== undefined) {
      body[apiField] = value;
    }
  }
  return body;
}

/**
 * Field errors of a refused job request, keyed by the frontend's field names
 * (e.g. `companyName` for the API's `company_name`).
 */
export function jobFieldErrors(fieldErrors: FieldErrors): Partial<Record<JobField, string>> {
  const errors: Partial<Record<JobField, string>> = {};
  for (const [field, apiField] of API_FIELDS) {
    const message = fieldErrors[apiField];
    if (message) {
      errors[field] = message;
    }
  }
  return errors;
}

/** Query parameters of the filters that are set (empty text and `null` mean "any"). */
export function jobFilterParams(filters: JobSearchFilters): URLSearchParams {
  const params = new URLSearchParams();
  const q = filters.q.trim();
  const location = filters.location.trim();
  if (q) {
    params.set('q', q);
  }
  if (location) {
    params.set('location', location);
  }
  if (filters.workMode) {
    params.set('work_mode', filters.workMode);
  }
  if (filters.employmentType) {
    params.set('employment_type', filters.employmentType);
  }
  return params;
}

/** GET /api/jobs — published jobs matching all filters, newest first. */
export function searchJobs(
  filters: JobSearchFilters,
  page: number,
  signal?: AbortSignal,
): Promise<Page<Job>> {
  const params = jobFilterParams(filters);
  for (const [name, value] of pageParams(page, PAGE_SIZE)) {
    params.set(name, value);
  }
  return apiRequest(`/jobs?${params.toString()}`, decodeJobPage, { signal });
}

/**
 * GET /api/jobs/{id} — a published job. With the access token of its
 * employer, a closed job is returned as well.
 */
export function fetchJob(
  id: number,
  { accessToken, signal }: { accessToken?: string; signal?: AbortSignal } = {},
): Promise<Job> {
  return apiRequest(`/jobs/${String(id)}`, decodeJob, { accessToken, signal });
}

/** POST /api/jobs — publishes a new job of the signed-in employer. */
export function createJob(details: JobDetails, accessToken: string): Promise<Job> {
  return apiRequest('/jobs', decodeJob, {
    method: 'POST',
    body: toRequestBody(details),
    accessToken,
  });
}

/** PATCH /api/jobs/{id} — edits, closes or reopens a job of the signed-in employer. */
export function updateJob(id: number, changes: JobChanges, accessToken: string): Promise<Job> {
  return apiRequest(`/jobs/${String(id)}`, decodeJob, {
    method: 'PATCH',
    body: toRequestBody(changes),
    accessToken,
  });
}

/** GET /api/employer/jobs — the signed-in employer's jobs, including closed ones. */
export function fetchEmployerJobs(
  page: number,
  accessToken: string,
  signal?: AbortSignal,
): Promise<Page<Job>> {
  return apiRequest(`/employer/jobs?${pageParams(page, PAGE_SIZE).toString()}`, decodeJobPage, {
    accessToken,
    signal,
  });
}
