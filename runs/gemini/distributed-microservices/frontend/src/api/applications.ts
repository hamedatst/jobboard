import { requestJson } from './client';
import type {
  ApplicationCreatePayload,
  ApplicationStatus,
  CandidateApplication,
  CandidateApplicationListResponse,
  EmployerApplication,
  EmployerApplicationListResponse,
} from '../types/applications';

export async function submitApplication(
  token: string,
  jobId: string,
  payload: ApplicationCreatePayload,
): Promise<CandidateApplication> {
  const { data } = await requestJson<CandidateApplication>(
    `/api/jobs/${encodeURIComponent(jobId)}/applications`,
    {
      method: 'POST',
      token,
      body: JSON.stringify(payload),
    },
  );
  return data;
}

export async function fetchCandidateApplications(
  token: string,
  page = 1,
  pageSize = 10,
  signal?: AbortSignal,
): Promise<CandidateApplicationListResponse> {
  const query = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
  });
  const { data } = await requestJson<CandidateApplicationListResponse>(
    `/api/me/applications?${query.toString()}`,
    {
      method: 'GET',
      token,
      signal,
    },
  );
  return data;
}

export async function fetchJobApplicants(
  token: string,
  jobId: string,
  page = 1,
  pageSize = 10,
  signal?: AbortSignal,
): Promise<EmployerApplicationListResponse> {
  const query = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
  });
  const { data } = await requestJson<EmployerApplicationListResponse>(
    `/api/jobs/${encodeURIComponent(jobId)}/applications?${query.toString()}`,
    {
      method: 'GET',
      token,
      signal,
    },
  );
  return data;
}

export async function updateApplicationStatus(
  token: string,
  applicationId: string,
  status: ApplicationStatus,
): Promise<EmployerApplication> {
  const { data } = await requestJson<EmployerApplication>(
    `/api/applications/${encodeURIComponent(applicationId)}/status`,
    {
      method: 'PATCH',
      token,
      body: JSON.stringify({ status }),
    },
  );
  return data;
}
