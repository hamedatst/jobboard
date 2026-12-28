import { apiRequest } from "./client";
import type {
  Application,
  ApplicationCreatePayload,
  ApplicationStatus,
  CandidateApplication,
  EmployerApplication,
} from "../types/applications";
import type { PaginatedResponse } from "../types/jobs";

export function submitApplication(
  token: string,
  jobId: number | string,
  payload: ApplicationCreatePayload,
): Promise<Application> {
  return apiRequest<Application>(`/jobs/${jobId}/applications`, {
    method: "POST",
    token,
    body: payload,
  });
}

export function fetchMyApplications(
  token: string,
  page = 1,
  pageSize = 10,
  signal?: AbortSignal,
): Promise<PaginatedResponse<CandidateApplication>> {
  const params = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
  });
  return apiRequest<PaginatedResponse<CandidateApplication>>(
    `/me/applications?${params.toString()}`,
    {
      method: "GET",
      token,
      signal,
    },
  );
}

export function fetchJobApplications(
  token: string,
  jobId: number | string,
  page = 1,
  pageSize = 10,
  signal?: AbortSignal,
): Promise<PaginatedResponse<EmployerApplication>> {
  const params = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
  });
  return apiRequest<PaginatedResponse<EmployerApplication>>(
    `/jobs/${jobId}/applications?${params.toString()}`,
    {
      method: "GET",
      token,
      signal,
    },
  );
}

export function updateApplicationStatus(
  token: string,
  applicationId: number | string,
  status: ApplicationStatus,
): Promise<Application> {
  return apiRequest<Application>(`/applications/${applicationId}/status`, {
    method: "PATCH",
    token,
    body: { status },
  });
}
