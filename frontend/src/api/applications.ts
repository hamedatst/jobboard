import {
  APPLICATION_STATUSES,
  type Applicant,
  type Application,
  type ApplicationStatus,
  type ApplicationSubmission,
  type CandidateApplication,
} from '../types/application';
import { JOB_STATUSES } from '../types/job';
import { PAGE_SIZE, type Page } from '../types/page';
import { apiRequest, type FieldErrors } from './client';
import { asObject, readNullableString, readNumber, readOneOf, readString } from './decode';
import { decodePage, pageParams } from './page';

type SubmissionField = keyof ApplicationSubmission;

/** Each submitted field, with its name in the API. */
const API_FIELDS: readonly (readonly [SubmissionField, string])[] = [
  ['coverLetter', 'cover_letter'],
  ['resumeUrl', 'resume_url'],
];

function decodeApplication(data: unknown): Application {
  const object = asObject(data);
  return {
    id: readNumber(object, 'id'),
    jobId: readNumber(object, 'job_id'),
    candidateId: readNumber(object, 'candidate_id'),
    coverLetter: readString(object, 'cover_letter'),
    resumeUrl: readNullableString(object, 'resume_url'),
    status: readOneOf(object, 'status', APPLICATION_STATUSES),
    createdAt: readString(object, 'created_at'),
    updatedAt: readString(object, 'updated_at'),
  };
}

function decodeCandidateApplication(data: unknown): CandidateApplication {
  const object = asObject(data);
  return {
    ...decodeApplication(object),
    jobTitle: readString(object, 'job_title'),
    companyName: readString(object, 'company_name'),
    jobStatus: readOneOf(object, 'job_status', JOB_STATUSES),
  };
}

function decodeApplicant(data: unknown): Applicant {
  const object = asObject(data);
  return { ...decodeApplication(object), candidateEmail: readString(object, 'candidate_email') };
}

/**
 * Field errors of a refused submission, keyed by the frontend's field names
 * (e.g. `coverLetter` for the API's `cover_letter`).
 */
export function applicationFieldErrors(
  fieldErrors: FieldErrors,
): Partial<Record<SubmissionField, string>> {
  const errors: Partial<Record<SubmissionField, string>> = {};
  for (const [field, apiField] of API_FIELDS) {
    const message = fieldErrors[apiField];
    if (message) {
      errors[field] = message;
    }
  }
  return errors;
}

/** POST /api/jobs/{id}/applications — the signed-in candidate applies for a published job. */
export function submitApplication(
  jobId: number,
  submission: ApplicationSubmission,
  accessToken: string,
): Promise<Application> {
  return apiRequest(`/jobs/${String(jobId)}/applications`, decodeApplication, {
    method: 'POST',
    body: { cover_letter: submission.coverLetter, resume_url: submission.resumeUrl },
    accessToken,
  });
}

/**
 * GET /api/me/applications — the signed-in candidate's applications, newest
 * first. With `jobId`, only the application for that job (if any).
 */
export function fetchMyApplications(
  page: number,
  accessToken: string,
  { jobId, signal }: { jobId?: number; signal?: AbortSignal } = {},
): Promise<Page<CandidateApplication>> {
  const params = pageParams(page, PAGE_SIZE);
  if (jobId !== undefined) {
    params.set('job_id', String(jobId));
  }
  return apiRequest(
    `/me/applications?${params.toString()}`,
    (data) => decodePage(data, decodeCandidateApplication),
    { accessToken, signal },
  );
}

/** GET /api/jobs/{id}/applications — the applicants of a job owned by the signed-in employer. */
export function fetchJobApplicants(
  jobId: number,
  page: number,
  accessToken: string,
  signal?: AbortSignal,
): Promise<Page<Applicant>> {
  return apiRequest(
    `/jobs/${String(jobId)}/applications?${pageParams(page, PAGE_SIZE).toString()}`,
    (data) => decodePage(data, decodeApplicant),
    { accessToken, signal },
  );
}

/** PATCH /api/applications/{id}/status — the job's employer sets the application status. */
export function updateApplicationStatus(
  applicationId: number,
  status: ApplicationStatus,
  accessToken: string,
): Promise<Application> {
  return apiRequest(`/applications/${String(applicationId)}/status`, decodeApplication, {
    method: 'PATCH',
    body: { status },
    accessToken,
  });
}
