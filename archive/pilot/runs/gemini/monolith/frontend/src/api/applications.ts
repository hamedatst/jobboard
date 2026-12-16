import { apiJsonRequest } from "./client";
import type {
  Application,
  ApplicationCreatePayload,
  ApplicationStatus,
  CandidateApplicationListResponse,
  EmployerApplicationListResponse,
} from "../types/application";

export function submitApplication(
  accessToken: string,
  jobId: number,
  payload: ApplicationCreatePayload,
  signal?: AbortSignal,
): Promise<Application> {
  return apiJsonRequest<Application>(`/jobs/${jobId}/applications`, {
    method: "POST",
    body: payload,
    accessToken,
    signal,
  });
}

export function fetchMyApplications(
  accessToken: string,
  page = 1,
  pageSize = 10,
  signal?: AbortSignal,
): Promise<CandidateApplicationListResponse> {
  const params = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
  });
  return apiJsonRequest<CandidateApplicationListResponse>(
    `/me/applications?${params.toString()}`,
    {
      method: "GET",
      accessToken,
      signal,
    },
  );
}

export function fetchJobApplications(
  accessToken: string,
  jobId: number,
  page = 1,
  pageSize = 10,
  signal?: AbortSignal,
): Promise<EmployerApplicationListResponse> {
  const params = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
  });
  return apiJsonRequest<EmployerApplicationListResponse>(
    `/jobs/${jobId}/applications?${params.toString()}`,
    {
      method: "GET",
      accessToken,
      signal,
    },
  );
}

export function updateApplicationStatus(
  accessToken: string,
  applicationId: number,
  status: ApplicationStatus,
  signal?: AbortSignal,
): Promise<Application> {
  return apiJsonRequest<Application>(`/applications/${applicationId}/status`, {
    method: "PATCH",
    body: { status },
    accessToken,
    signal,
  });
}
