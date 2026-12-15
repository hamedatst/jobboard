import { CANDIDATE } from './auth';
import { jsonResponse } from './http';

export const COVER_LETTER = 'I have five years of experience with Python and PostgreSQL.';

export interface ApplicationPayloadFields {
  id: number;
  job_id: number;
  candidate_id: number;
  cover_letter: string;
  resume_url: string | null;
  status: string;
  created_at: string;
  updated_at: string;
}

/** An application as returned by the API, from `CANDIDATE` for job 1 unless overridden. */
export function applicationPayload(
  overrides: Partial<ApplicationPayloadFields> = {},
): ApplicationPayloadFields {
  return {
    id: 5,
    job_id: 1,
    candidate_id: CANDIDATE.id,
    cover_letter: COVER_LETTER,
    resume_url: null,
    status: 'Submitted',
    created_at: '2026-12-10T10:00:00Z',
    updated_at: '2026-12-10T10:00:00Z',
    ...overrides,
  };
}

export function candidateApplicationPayload(
  overrides: Partial<ApplicationPayloadFields> & {
    job_title?: string;
    job_company_name?: string;
    job_status?: string;
  } = {},
) {
  return {
    job_title: 'Backend Engineer',
    job_company_name: 'Acme Corp',
    job_status: 'Published',
    ...applicationPayload(overrides),
    ...overrides,
  };
}

export function applicantPayload(
  overrides: Partial<ApplicationPayloadFields> & { candidate_email?: string } = {},
) {
  return { candidate_email: CANDIDATE.email, ...applicationPayload(overrides), ...overrides };
}

export function applicationResponse(
  overrides: Partial<ApplicationPayloadFields> = {},
  status = 200,
): Response {
  return jsonResponse(status, applicationPayload(overrides));
}

export function listResponse(
  items: object[],
  { page = 1, pageSize = 10, total = items.length } = {},
): Response {
  return jsonResponse(200, { items, page, page_size: pageSize, total });
}
