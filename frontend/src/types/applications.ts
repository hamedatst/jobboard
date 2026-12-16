export type ApplicationStatus = 'Submitted' | 'Reviewed' | 'Rejected';

export const APPLICATION_STATUSES: readonly ApplicationStatus[] = [
  'Submitted',
  'Reviewed',
  'Rejected',
] as const;

export interface CandidateApplication {
  id: string;
  job_id: string;
  candidate_id: string;
  cover_letter: string;
  resume_url: string | null;
  status: ApplicationStatus;
  created_at: string;
  updated_at: string;
  job_title: string;
  company_name?: string;
  job_status?: string;
}

export interface EmployerApplication extends CandidateApplication {
  candidate_email: string;
}

export interface CandidateApplicationListResponse {
  items: CandidateApplication[];
  page: number;
  page_size: number;
  total: number;
}

export interface EmployerApplicationListResponse {
  items: EmployerApplication[];
  page: number;
  page_size: number;
  total: number;
}

export interface ApplicationCreatePayload {
  cover_letter: string;
  resume_url: string | null;
}
