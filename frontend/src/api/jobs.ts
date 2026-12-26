import { apiRequest } from "./client";
import type {
  Job,
  JobCreatePayload,
  JobSearchParams,
  JobUpdatePayload,
  PaginatedResponse,
} from "../types/jobs";

export function searchPublicJobs(
  params: JobSearchParams = {},
  signal?: AbortSignal,
): Promise<PaginatedResponse<Job>> {
  const search = new URLSearchParams();
  if (params.q && params.q.trim()) {
    search.set("q", params.q.trim());
  }
  if (params.location && params.location.trim()) {
    search.set("location", params.location.trim());
  }
  if (params.work_mode) {
    search.set("work_mode", params.work_mode);
  }
  if (params.employment_type) {
    search.set("employment_type", params.employment_type);
  }
  if (params.page && params.page >= 1) {
    search.set("page", String(params.page));
  }
  if (params.page_size && params.page_size >= 1) {
    search.set("page_size", String(params.page_size));
  }

  const queryString = search.toString();
  const path = queryString ? `/jobs?${queryString}` : "/jobs";
  return apiRequest<PaginatedResponse<Job>>(path, {
    method: "GET",
    signal,
  });
}

export function fetchJobById(
  jobId: number | string,
  signal?: AbortSignal,
  token?: string | null,
): Promise<Job> {
  return apiRequest<Job>(`/jobs/${jobId}`, {
    method: "GET",
    token,
    signal,
  });
}

export function fetchEmployerJobs(
  token: string,
  page = 1,
  pageSize = 10,
  signal?: AbortSignal,
): Promise<PaginatedResponse<Job>> {
  const search = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
  });
  return apiRequest<PaginatedResponse<Job>>(`/employer/jobs?${search.toString()}`, {
    method: "GET",
    token,
    signal,
  });
}

export function createJob(token: string, payload: JobCreatePayload): Promise<Job> {
  return apiRequest<Job>("/jobs", {
    method: "POST",
    token,
    body: payload,
  });
}

export function updateJob(
  token: string,
  jobId: number | string,
  payload: JobUpdatePayload,
): Promise<Job> {
  return apiRequest<Job>(`/jobs/${jobId}`, {
    method: "PATCH",
    token,
    body: payload,
  });
}
