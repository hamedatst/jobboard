import { apiRequest } from "./client";
import type {
  CreateJobPayload,
  Job,
  JobSearchParams,
  PaginatedResponse,
  UpdateJobPayload,
} from "../types/job";

function buildQueryString(params: Record<string, string | number | undefined>): string {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && String(value).trim().length > 0) {
      searchParams.set(key, String(value).trim());
    }
  }
  const serialized = searchParams.toString();
  return serialized ? `?${serialized}` : "";
}

export async function fetchPublicJobs(
  params: JobSearchParams = {},
  signal?: AbortSignal
): Promise<PaginatedResponse<Job>> {
  const query = buildQueryString({
    q: params.q,
    location: params.location,
    work_mode: params.work_mode || undefined,
    employment_type: params.employment_type || undefined,
    page: params.page ?? 1,
    page_size: params.page_size ?? 10,
  });

  return apiRequest<PaginatedResponse<Job>>(`/api/jobs${query}`, {
    method: "GET",
    signal,
  });
}

export async function fetchJobById(
  jobId: number | string,
  signal?: AbortSignal,
  token?: string | null
): Promise<Job> {
  return apiRequest<Job>(`/api/jobs/${encodeURIComponent(String(jobId))}`, {
    method: "GET",
    token,
    signal,
  });
}

export async function fetchEmployerJobs(
  token: string,
  params: { page?: number; page_size?: number } = {},
  signal?: AbortSignal
): Promise<PaginatedResponse<Job>> {
  const query = buildQueryString({
    page: params.page ?? 1,
    page_size: params.page_size ?? 10,
  });

  return apiRequest<PaginatedResponse<Job>>(`/api/employer/jobs${query}`, {
    method: "GET",
    token,
    signal,
  });
}

export async function createJob(token: string, payload: CreateJobPayload): Promise<Job> {
  return apiRequest<Job>("/api/jobs", {
    method: "POST",
    token,
    body: JSON.stringify(payload),
  });
}

export async function updateJob(
  token: string,
  jobId: number | string,
  payload: UpdateJobPayload
): Promise<Job> {
  return apiRequest<Job>(`/api/jobs/${encodeURIComponent(String(jobId))}`, {
    method: "PATCH",
    token,
    body: JSON.stringify(payload),
  });
}
