import { apiJsonRequest } from "./client";
import type {
  Job,
  JobCreatePayload,
  JobListResponse,
  JobSearchFilters,
  JobUpdatePayload,
} from "../types/job";

export function searchPublicJobs(
  filters: JobSearchFilters = {},
  signal?: AbortSignal,
): Promise<JobListResponse> {
  const params = new URLSearchParams();
  if (filters.q && filters.q.trim()) {
    params.set("q", filters.q.trim());
  }
  if (filters.location && filters.location.trim()) {
    params.set("location", filters.location.trim());
  }
  if (filters.work_mode) {
    params.set("work_mode", filters.work_mode);
  }
  if (filters.employment_type) {
    params.set("employment_type", filters.employment_type);
  }
  if (filters.page !== undefined) {
    params.set("page", String(filters.page));
  }
  if (filters.page_size !== undefined) {
    params.set("page_size", String(filters.page_size));
  }
  const queryString = params.toString();
  const path = queryString ? `/jobs?${queryString}` : "/jobs";
  return apiJsonRequest<JobListResponse>(path, { method: "GET", signal });
}

export function fetchJobDetails(
  jobId: number,
  signal?: AbortSignal,
  accessToken?: string | null,
): Promise<Job> {
  return apiJsonRequest<Job>(`/jobs/${jobId}`, {
    method: "GET",
    accessToken,
    signal,
  });
}

export function fetchEmployerJobs(
  accessToken: string,
  page = 1,
  pageSize = 10,
  signal?: AbortSignal,
): Promise<JobListResponse> {
  const params = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
  });
  return apiJsonRequest<JobListResponse>(`/employer/jobs?${params.toString()}`, {
    method: "GET",
    accessToken,
    signal,
  });
}

export function createJob(
  accessToken: string,
  payload: JobCreatePayload,
  signal?: AbortSignal,
): Promise<Job> {
  return apiJsonRequest<Job>("/jobs", {
    method: "POST",
    body: payload,
    accessToken,
    signal,
  });
}

export function updateJob(
  accessToken: string,
  jobId: number,
  payload: JobUpdatePayload,
  signal?: AbortSignal,
): Promise<Job> {
  return apiJsonRequest<Job>(`/jobs/${jobId}`, {
    method: "PATCH",
    body: payload,
    accessToken,
    signal,
  });
}
