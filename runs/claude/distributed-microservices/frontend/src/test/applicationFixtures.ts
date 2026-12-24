import { CANDIDATE } from './authFixtures';
import { type ApiHandler, jsonResponse } from './fetchMocks';

/** An application as the API returns it (snake_case fields). */
export interface ApiApplication {
  id: number;
  job_id: number;
  candidate_id: number;
  cover_letter: string;
  resume_url: string | null;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface ApiCandidateApplication extends ApiApplication {
  job_title: string;
  company_name: string;
  job_status: string;
}

export interface ApiApplicant extends ApiApplication {
  candidate_email: string | null;
}

export const COVER_LETTER =
  'I have built recruitment tools for five years.\nI would love to help your team.';
export const RESUME_URL = 'https://example.com/cv/ada.pdf';

export function apiApplication(overrides: Partial<ApiApplication> = {}): ApiApplication {
  return {
    id: 31,
    job_id: 7,
    candidate_id: CANDIDATE.id,
    cover_letter: COVER_LETTER,
    resume_url: RESUME_URL,
    status: 'Submitted',
    created_at: '2026-05-06T10:00:00+00:00',
    updated_at: '2026-05-06T10:00:00+00:00',
    ...overrides,
  };
}

export function apiCandidateApplication(
  overrides: Partial<ApiCandidateApplication> = {},
): ApiCandidateApplication {
  return {
    ...apiApplication(),
    job_title: 'Backend Engineer',
    company_name: 'Acme Corp',
    job_status: 'Published',
    ...overrides,
  };
}

export function apiApplicant(overrides: Partial<ApiApplicant> = {}): ApiApplicant {
  return { ...apiApplication(), candidate_email: CANDIDATE.email, ...overrides };
}

/** A list response body as the API returns it. */
export function pageBody<T>(items: T[], { page = 1, pageSize = 10, total = items.length } = {}) {
  return { items, page, page_size: pageSize, total };
}

/** Answers with a page of applications. */
export function applicationPage(
  items: ApiApplication[],
  options?: Parameters<typeof pageBody>[1],
): ApiHandler {
  return () => jsonResponse(200, pageBody(items, options));
}
