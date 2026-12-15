import { apiRequest } from "./client";
import type {
  Application,
  ApplicationStatus,
  CandidateApplication,
  EmployerApplicant,
  SubmitApplicationPayload,
} from "../types/application";
import type { PaginatedResponse } from "../types/job";

function buildPaginationQuery(page = 1, pageSize = 10): string {
  const params = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
  });
  return `?${params.toString()}`;
}

export async function submitApplication(
  token: string,
  jobId: number | string,
  payload: SubmitApplicationPayload
): Promise<Application> {
  return apiRequest<Application>(
    `/api/jobs/${encodeURIComponent(String(jobId))}/applications`,
    {
      method: "POST",
      token,
      body: JSON.stringify(payload),
    }
  );
}

export async function fetchMyApplications(
  token: string,
  params: { page?: number; page_size?: number } = {},
  signal?: AbortSignal
): Promise<PaginatedResponse<CandidateApplication>> {
  const query = buildPaginationQuery(params.page ?? 1, params.page_size ?? 10);
  return apiRequest<PaginatedResponse<CandidateApplication>>(
    `/api/me/applications${query}`,
    {
      method: "GET",
      token,
      signal,
    }
  );
}

export async function fetchJobApplicants(
  token: string,
  jobId: number | string,
  params: { page?: number; page_size?: number } = {},
  signal?: AbortSignal
): Promise<PaginatedResponse<EmployerApplicant>> {
  const query = buildPaginationQuery(params.page ?? 1, params.page_size ?? 10);
  return apiRequest<PaginatedResponse<EmployerApplicant>>(
    `/api/jobs/${encodeURIComponent(String(jobId))}/applications${query}`,
    {
      method: "GET",
      token,
      signal,
    }
  );
}

export async function updateApplicationStatus(
  token: string,
  applicationId: number | string,
  status: ApplicationStatus
): Promise<Application> {
  return apiRequest<Application>(
    `/api/applications/${encodeURIComponent(String(applicationId))}/status`,
    {
      method: "PATCH",
      token,
      body: JSON.stringify({ status }),
    }
  );
}
