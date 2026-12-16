import { isOneOf, isRecord } from '../lib/guards';
import {
  APPLICATION_STATUSES,
  type Application,
  type ApplicationInput,
  type ApplicationPage,
  type ApplicationStatus,
  type CandidateApplication,
  type JobApplicant,
} from '../types/applications';
import { JOB_STATUSES, type JobStatus } from '../types/jobs';
import { requestJson } from './client';

/** Page size used by the application lists (the API default). */
export const APPLICATIONS_PAGE_SIZE = 10;

interface ApplicationPayload {
  id: number;
  job_id: number;
  candidate_id: number;
  cover_letter: string;
  resume_url: string | null;
  status: ApplicationStatus;
  created_at: string;
  updated_at: string;
}

interface CandidateApplicationPayload extends ApplicationPayload {
  job_title: string;
  job_company_name: string;
  job_status: JobStatus;
}

interface JobApplicantPayload extends ApplicationPayload {
  candidate_email: string;
}

interface PagePayload<Item> {
  items: Item[];
  page: number;
  page_size: number;
  total: number;
}

function isApplicationPayload(body: unknown): body is ApplicationPayload {
  return (
    isRecord(body) &&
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

function isCandidateApplicationPayload(body: unknown): body is CandidateApplicationPayload {
  return (
    isApplicationPayload(body) &&
    'job_title' in body &&
    typeof body.job_title === 'string' &&
    'job_company_name' in body &&
    typeof body.job_company_name === 'string' &&
    'job_status' in body &&
    isOneOf(JOB_STATUSES, body.job_status)
  );
}

function isJobApplicantPayload(body: unknown): body is JobApplicantPayload {
  return (
    isApplicationPayload(body) &&
    'candidate_email' in body &&
    typeof body.candidate_email === 'string'
  );
}

function isPagePayload<Item>(isItem: (item: unknown) => item is Item) {
  return (body: unknown): body is PagePayload<Item> =>
    isRecord(body) &&
    Array.isArray(body.items) &&
    body.items.every(isItem) &&
    typeof body.page === 'number' &&
    typeof body.page_size === 'number' &&
    typeof body.total === 'number';
}

function toApplication(payload: ApplicationPayload): Application {
  return {
    id: payload.id,
    jobId: payload.job_id,
    candidateId: payload.candidate_id,
    coverLetter: payload.cover_letter,
    resumeUrl: payload.resume_url,
    status: payload.status,
    createdAt: payload.created_at,
    updatedAt: payload.updated_at,
  };
}

function toPage<Payload, Item>(
  payload: PagePayload<Payload>,
  toItem: (item: Payload) => Item,
): ApplicationPage<Item> {
  return {
    items: payload.items.map(toItem),
    page: payload.page,
    pageSize: payload.page_size,
    total: payload.total,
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
    jobTitle: item.job_title,
    jobCompanyName: item.job_company_name,
    jobStatus: item.job_status,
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
    candidateEmail: item.candidate_email,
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
