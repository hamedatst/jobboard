import {
  APPLICATION_STATUSES,
  type Application,
  type ApplicationInput,
  type ApplicationPage,
  type ApplicationStatus,
  type CandidateApplication,
  type JobApplicant,
} from '../types/applications';
import { JOB_STATUSES } from '../types/jobs';
import { requestJson } from './client';

/** Page size used by the application lists (the API default). */
export const APPLICATIONS_PAGE_SIZE = 10;

type Payload = Record<string, unknown>;

function isObject(value: unknown): value is Payload {
  return typeof value === 'object' && value !== null;
}

function isOneOf<T extends string>(values: readonly T[], value: unknown): value is T {
  return typeof value === 'string' && (values as readonly string[]).includes(value);
}

function isApplicationPayload(body: unknown): body is Payload {
  return (
    isObject(body) &&
    typeof body.id === 'number' &&
    typeof body.job_id === 'number' &&
    typeof body.candidate_id === 'number' &&
    typeof body.cover_letter === 'string' &&
    (body.resume_url === null || typeof body.resume_url === 'string') &&
    isOneOf(APPLICATION_STATUSES, body.status) &&
    typeof body.created_at === 'string' &&
    typeof body.updated_at === 'string'
  );
}

function isCandidateApplicationPayload(body: unknown): body is Payload {
  return (
    isApplicationPayload(body) &&
    typeof body.job_title === 'string' &&
    typeof body.job_company_name === 'string' &&
    isOneOf(JOB_STATUSES, body.job_status)
  );
}

function isJobApplicantPayload(body: unknown): body is Payload {
  return isApplicationPayload(body) && typeof body.candidate_email === 'string';
}

function isPagePayload(isItem: (item: unknown) => boolean) {
  return (body: unknown): body is Payload & { items: Payload[] } =>
    isObject(body) &&
    Array.isArray(body.items) &&
    body.items.every(isItem) &&
    typeof body.page === 'number' &&
    typeof body.page_size === 'number' &&
    typeof body.total === 'number';
}

/** Converts a payload that passed `isApplicationPayload`. */
function toApplication(payload: Payload): Application {
  return {
    id: payload.id as number,
    jobId: payload.job_id as number,
    candidateId: payload.candidate_id as number,
    coverLetter: payload.cover_letter as string,
    resumeUrl: payload.resume_url as string | null,
    status: payload.status as ApplicationStatus,
    createdAt: payload.created_at as string,
    updatedAt: payload.updated_at as string,
  };
}

function toPage<Item>(
  payload: Payload & { items: Payload[] },
  toItem: (item: Payload) => Item,
): ApplicationPage<Item> {
  return {
    items: payload.items.map(toItem),
    page: payload.page as number,
    pageSize: payload.page_size as number,
    total: payload.total as number,
  };
}

function pageQuery(page: number): string {
  return new URLSearchParams({
    page: String(page),
    page_size: String(APPLICATIONS_PAGE_SIZE),
  }).toString();
}

/** `POST /api/jobs/{id}/applications`: applies for a published job (HTTP 201). */
export async function submitApplication(
  accessToken: string,
  jobId: number,
  { coverLetter, resumeUrl }: ApplicationInput,
): Promise<Application> {
  const body = await requestJson(`/api/jobs/${String(jobId)}/applications`, isApplicationPayload, {
    method: 'POST',
    json: { cover_letter: coverLetter, resume_url: resumeUrl },
    accessToken,
  });
  return toApplication(body);
}

/** `GET /api/me/applications`: the candidate's own applications, newest first. */
export async function fetchMyApplications(
  accessToken: string,
  page: number,
  signal?: AbortSignal,
): Promise<ApplicationPage<CandidateApplication>> {
  const body = await requestJson(
    `/api/me/applications?${pageQuery(page)}`,
    isPagePayload(isCandidateApplicationPayload),
    { accessToken, signal },
  );
  return toPage(body, (item) => ({
    ...toApplication(item),
    jobTitle: item.job_title as string,
    jobCompanyName: item.job_company_name as string,
    jobStatus: item.job_status as CandidateApplication['jobStatus'],
  }));
}

/** `GET /api/jobs/{id}/applications`: applicants of a job owned by the employer. */
export async function fetchJobApplicants(
  accessToken: string,
  jobId: number,
  page: number,
  signal?: AbortSignal,
): Promise<ApplicationPage<JobApplicant>> {
  const body = await requestJson(
    `/api/jobs/${String(jobId)}/applications?${pageQuery(page)}`,
    isPagePayload(isJobApplicantPayload),
    { accessToken, signal },
  );
  return toPage(body, (item) => ({
    ...toApplication(item),
    candidateEmail: item.candidate_email as string,
  }));
}

/** `PATCH /api/applications/{id}/status`: sets the status of an application to an owned job. */
export async function updateApplicationStatus(
  accessToken: string,
  applicationId: number,
  status: ApplicationStatus,
): Promise<Application> {
  const body = await requestJson(
    `/api/applications/${String(applicationId)}/status`,
    isApplicationPayload,
    { method: 'PATCH', json: { status }, accessToken },
  );
  return toApplication(body);
}
