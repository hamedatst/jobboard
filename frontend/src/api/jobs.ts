import { requestJson } from './client';
import type {
  Job,
  JobCreatePayload,
  JobListResponse,
  JobSearchParams,
  JobUpdatePayload,
} from '../types/jobs';

export async function searchPublicJobs(
  params: JobSearchParams = {},
  signal?: AbortSignal,
): Promise<JobListResponse> {
  const query = new URLSearchParams();
  if (params.q && params.q.trim()) {
    query.set('q', params.q.trim());
  }
  if (params.location && params.location.trim()) {
    query.set('location', params.location.trim());
  }
  if (params.work_mode) {
    query.set('work_mode', params.work_mode);
  }
  if (params.employment_type) {
    query.set('employment_type', params.employment_type);
  }
  if (params.page && params.page >= 1) {
    query.set('page', String(params.page));
  }
  if (params.page_size && params.page_size >= 1) {
    query.set('page_size', String(params.page_size));
  }

  const suffix = query.toString() ? `?${query.toString()}` : '';
  const { data } = await requestJson<JobListResponse>(`/api/jobs${suffix}`, {
    method: 'GET',
    signal,
  });
  return data;
}

export async function fetchJobDetails(
  jobId: string,
  token?: string | null,
  signal?: AbortSignal,
): Promise<Job> {
  const { data } = await requestJson<Job>(`/api/jobs/${encodeURIComponent(jobId)}`, {
    method: 'GET',
    token,
    signal,
  });
  return data;
}

export async function fetchEmployerJobs(
  token: string,
  page = 1,
  pageSize = 10,
  signal?: AbortSignal,
): Promise<JobListResponse> {
  const query = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
  });
  const { data } = await requestJson<JobListResponse>(`/api/employer/jobs?${query.toString()}`, {
    method: 'GET',
    token,
    signal,
  });
  return data;
}

export async function createJob(token: string, payload: JobCreatePayload): Promise<Job> {
  const { data } = await requestJson<Job>('/api/jobs', {
    method: 'POST',
    token,
    body: JSON.stringify(payload),
  });
  return data;
}

export async function updateJob(
  token: string,
  jobId: string,
  payload: JobUpdatePayload,
): Promise<Job> {
  const { data } = await requestJson<Job>(`/api/jobs/${encodeURIComponent(jobId)}`, {
    method: 'PATCH',
    token,
    body: JSON.stringify(payload),
  });
  return data;
}
