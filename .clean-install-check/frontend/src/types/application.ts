import type { JobStatus } from './job';

/** Job applications as exchanged with the API (see docs/SRS.md, "Application resources"). */

export const APPLICATION_STATUSES = ['Submitted', 'Reviewed', 'Rejected'] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export interface Application {
  id: number;
  jobId: number;
  candidateId: number;
  coverLetter: string;
  /** Absolute HTTP(S) URL, or `null` when the candidate did not provide one. */
  resumeUrl: string | null;
  status: ApplicationStatus;
  /** ISO 8601 timestamps with time zone; `createdAt` is the submission time. */
  createdAt: string;
  updatedAt: string;
}

/** An application in the candidate's own list, with the job it was submitted for. */
export interface CandidateApplication extends Application {
  jobTitle: string;
  companyName: string;
  /** Closed jobs keep their applications, but are no longer publicly visible. */
  jobStatus: JobStatus;
}

/** An application in the list of a job's applicants, as its employer sees it. */
export interface Applicant extends Application {
  candidateEmail: string;
}

/** What a candidate sends to apply for a job. */
export interface ApplicationSubmission {
  coverLetter: string;
  resumeUrl: string | null;
}
