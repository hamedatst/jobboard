import { ApiError, record, request } from '../shared/api';

export const statuses = ['Submitted', 'Reviewed', 'Rejected'] as const;
export type Status = typeof statuses[number];
export interface Application {
  id: number;
  job_id: number;
  candidate_id: number;
  cover_letter: string;
  resume_url: string | null;
  status: Status;
  created_at: string;
  updated_at: string;
}
export interface TrackingItem extends Application { job_title: string }
export interface Applicant extends Application { candidate_email: string }

export function isHttpUrl(value: string) {
  if (!/^https?:\/\/[^/?#]/i.test(value) || /[\s\\\u0000-\u001f\u007f]|%(?![\da-f]{2})/i.test(value)) return false;
  try { return Boolean(new URL(value).hostname); } catch { return false; }
}

function application(value: unknown): Application {
  if (!record(value) || typeof value.id !== 'number' || typeof value.job_id !== 'number' ||
      typeof value.candidate_id !== 'number' || typeof value.cover_letter !== 'string' ||
      !(value.resume_url === null || (typeof value.resume_url === 'string' && isHttpUrl(value.resume_url))) ||
      typeof value.created_at !== 'string' || !Number.isFinite(Date.parse(value.created_at)) ||
      typeof value.updated_at !== 'string') throw unreadable();
  const status = statuses.find(item => item === value.status);
  if (!status) throw unreadable();
  return { id: value.id, job_id: value.job_id, candidate_id: value.candidate_id, cover_letter: value.cover_letter,
    resume_url: value.resume_url, status, created_at: value.created_at, updated_at: value.updated_at };
}

function unreadable() { return new ApiError(0, 'Unable to read the application. Please try again.'); }

function readPage<T>(value: unknown, decode: (item: unknown) => T) {
  if (!record(value) || !Array.isArray(value.items) || typeof value.total !== 'number' ||
      typeof value.page !== 'number' || typeof value.page_size !== 'number') throw unreadable();
  return { items: value.items.map(decode), total: value.total, page: value.page, page_size: value.page_size };
}

export async function loadTracking(path: string, signal: AbortSignal, token?: string) {
  return readPage(await request(path, 'GET', signal, token), (item): TrackingItem => {
    if (!record(item) || typeof item.job_title !== 'string') throw unreadable();
    return { ...application(item), job_title: item.job_title };
  });
}
export async function loadApplicants(path: string, signal: AbortSignal, token?: string) {
  const value = await request(path, 'GET', signal, token);
  if (!record(value) || typeof value.job_title !== 'string') throw unreadable();
  const page = readPage(value, (item): Applicant => {
    if (!record(item) || typeof item.candidate_email !== 'string') throw unreadable();
    return { ...application(item), candidate_email: item.candidate_email };
  });
  return { ...page, job_title: value.job_title };
}
export async function submitApplication(jobId: number, cover_letter: string, resume_url: string | null,
                                        token: string, signal: AbortSignal) {
  return application(await request('/jobs/' + jobId + '/applications', 'POST', signal, token,
    { cover_letter, resume_url }, ['This job is closed.', 'You have already applied for this job.']));
}
export async function updateStatus(id: number, status: Status, token: string, signal: AbortSignal) {
  return application(await request('/applications/' + id + '/status', 'PATCH', signal, token,
    { status }, ['Application not found.']));
}
