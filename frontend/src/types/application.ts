import type { JobStatus } from "./job";

export type ApplicationStatus = "Submitted" | "Reviewed" | "Rejected";

export const APPLICATION_STATUSES: readonly ApplicationStatus[] = [
  "Submitted",
  "Reviewed",
  "Rejected",
];

export interface Application {
  id: number;
  job_id: number;
  candidate_id: number;
  cover_letter: string;
  resume_url: string | null;
  status: ApplicationStatus;
  created_at: string;
  updated_at: string;
}

export interface CandidateApplicationItem extends Application {
  job_title: string;
  company_name: string;
  job_status: JobStatus;
}

export interface CandidateApplicationListResponse {
  items: CandidateApplicationItem[];
  page: number;
  page_size: number;
  total: number;
}

export interface EmployerApplicationItem extends Application {
  candidate_email: string;
}

export interface EmployerApplicationListResponse {
  items: EmployerApplicationItem[];
  page: number;
  page_size: number;
  total: number;
}

export interface ApplicationCreatePayload {
  cover_letter: string;
  resume_url?: string | null;
}
