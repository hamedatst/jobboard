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

export interface CandidateApplication extends Application {
  job_title: string;
}

export interface EmployerApplication extends Application {
  candidate_email: string;
}

export interface ApplicationCreatePayload {
  cover_letter: string;
  resume_url?: string | null;
}
