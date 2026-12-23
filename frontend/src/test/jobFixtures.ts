import { EMPLOYER } from './authFixtures';
import { type ApiHandler, jsonResponse } from './fetchMocks';

/** A job as the API returns it (snake_case fields). */
export interface ApiJob {
  id: number;
  employer_id: number;
  title: string;
  company_name: string;
  description: string;
  location: string;
  work_mode: string;
  employment_type: string;
  status: string;
  created_at: string;
  updated_at: string;
}

export const DESCRIPTION =
  'Build and operate the services behind our recruitment platform.\nWork with a small team.';

export function apiJob(overrides: Partial<ApiJob> = {}): ApiJob {
  return {
    id: 7,
    employer_id: EMPLOYER.id,
    title: 'Backend Engineer',
    company_name: 'Acme Corp',
    description: DESCRIPTION,
    location: 'Berlin, Germany',
    work_mode: 'Hybrid',
    employment_type: 'Full-time',
    status: 'Published',
    created_at: '2026-05-04T09:30:00+00:00',
    updated_at: '2026-05-04T09:30:00+00:00',
    ...overrides,
  };
}

/** `count` published jobs with ids `count`…1 (newest first, as the API orders them). */
export function apiJobs(count: number, overrides: Partial<ApiJob> = {}): ApiJob[] {
  return Array.from({ length: count }, (_, index) => {
    const id = count - index;
    return apiJob({ id, title: `Job number ${id}`, ...overrides });
  });
}

export function jobPage(
  items: ApiJob[],
  { page = 1, pageSize = 10, total = items.length } = {},
): { items: ApiJob[]; page: number; page_size: number; total: number } {
  return { items, page, page_size: pageSize, total };
}

/** Answers with a page of jobs. */
export function pageOf(items: ApiJob[], options?: Parameters<typeof jobPage>[1]): ApiHandler {
  return () => jsonResponse(200, jobPage(items, options));
}

export const notFound: ApiHandler = () => jsonResponse(404, { detail: 'Job not found.' });
