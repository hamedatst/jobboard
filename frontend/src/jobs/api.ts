import { ApiError, record, request } from '../shared/api';

export const workModes = ['Remote', 'Hybrid', 'On-site'] as const;
export const employmentTypes = ['Full-time', 'Part-time', 'Internship'] as const;

export interface JobFields {
  title: string;
  company_name: string;
  description: string;
  location: string;
  work_mode: typeof workModes[number];
  employment_type: typeof employmentTypes[number];
}
export type JobStatus = 'Published' | 'Closed';
export interface Job extends JobFields {
  id: number;
  employer_id: number;
  status: JobStatus;
  created_at: string;
  updated_at: string;
}
export interface JobPage {
  items: Job[];
  total: number;
  page: number;
  page_size: number;
}
function isJob(value: unknown): value is Job {
  return record(value) && Number.isSafeInteger(value.id) && Number.isSafeInteger(value.employer_id) &&
    ['title', 'description', 'company_name', 'location'].every(key => typeof value[key] === 'string') &&
    workModes.some(mode => mode === value.work_mode) && employmentTypes.some(type => type === value.employment_type) &&
    (value.status === 'Published' || value.status === 'Closed') &&
    [value.created_at, value.updated_at].every(date => typeof date === 'string' && Number.isFinite(Date.parse(date)));
}

function decodeJob(value: unknown): Job {
  if (!isJob(value)) throw new ApiError(0, 'Unable to read this posting. Please try again.');
  return value;
}

export async function loadJobs(path: string, signal: AbortSignal, token?: string): Promise<JobPage> {
  const value: unknown = await request(path, 'GET', signal, token);
  if (!record(value) || !Array.isArray(value.items) || !value.items.every(isJob) ||
      typeof value.total !== 'number' || typeof value.page !== 'number' || typeof value.page_size !== 'number') {
    throw new ApiError(0, 'Unable to read the postings. Please try again.');
  }
  return { items: value.items, page: value.page, page_size: value.page_size, total: value.total };
}
export async function loadJob(path: string, signal: AbortSignal, token?: string): Promise<Job> {
  return decodeJob(await request(path, 'GET', signal, token));
}
export async function saveJob(id: number | undefined, changes: Partial<Record<keyof JobFields | 'status', string>>,
                              token: string, signal: AbortSignal): Promise<Job> {
  const value: unknown = await request(id === undefined ? '/jobs' : '/jobs/' + id, id === undefined ? 'POST' : 'PATCH',
    signal, token, changes);
  return decodeJob(value);
}
