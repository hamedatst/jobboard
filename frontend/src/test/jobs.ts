import { EMPLOYER } from './auth';
import { jsonResponse } from './http';

export interface JobPayloadFields {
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

/** A job as returned by the API, owned by `EMPLOYER` unless overridden. */
export function jobPayload(overrides: Partial<JobPayloadFields> = {}): JobPayloadFields {
  return {
    id: 1,
    employer_id: EMPLOYER.id,
    title: 'Backend Engineer',
    company_name: 'Acme Corp',
    description:
      'Build and maintain the services behind our recruitment platform.\n\nYou will work with Python and PostgreSQL.',
    location: 'Ferrara, Italy',
    work_mode: 'Hybrid',
    employment_type: 'Full-time',
    status: 'Published',
    created_at: '2026-12-01T09:00:00Z',
    updated_at: '2026-12-01T09:00:00Z',
    ...overrides,
  };
}

export function jobResponse(overrides: Partial<JobPayloadFields> = {}, status = 200): Response {
  return jsonResponse(status, jobPayload(overrides));
}

export function jobPageResponse(
  items: JobPayloadFields[],
  { page = 1, pageSize = 10, total = items.length } = {},
): Response {
  return jsonResponse(200, { items, page, page_size: pageSize, total });
}
