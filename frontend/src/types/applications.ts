import type { JobStatus } from './jobs';

/** Application types exchanged with the application endpoints (README "Applications"). */
export const APPLICATION_STATUSES = ['Submitted', 'Reviewed', 'Rejected'] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

/** What a candidate sends when applying; `resumeUrl` is `null` when no link is given. */
export interface ApplicationSubmission {
  coverLetter: string;
  resumeUrl: string | null;
}

export interface Application extends ApplicationSubmission {
  id: number;
  jobId: number;
  candidateId: number;
  status: ApplicationStatus;
  /** ISO 8601 timestamps with timezone; `createdAt` is the submission time. */
  createdAt: string;
  updatedAt: string;
}

/** An application in the candidate's own list, with the job it was sent to. */
export interface CandidateApplication extends Application {
  jobTitle: string;
  companyName: string;
  jobStatus: JobStatus;
}

/** An application in an employer's applicant list. */
export interface Applicant extends Application {
  /** `null` while the candidate's account has not reached the Applications service yet. */
  candidateEmail: string | null;
}
