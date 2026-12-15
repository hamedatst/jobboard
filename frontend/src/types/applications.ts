import type { JobStatus } from './jobs';

export const APPLICATION_STATUSES = ['Submitted', 'Reviewed', 'Rejected'] as const;

export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export interface Application {
  id: number;
  jobId: number;
  candidateId: number;
  coverLetter: string;
  resumeUrl: string | null;
  status: ApplicationStatus;
  createdAt: string;
  updatedAt: string;
}

/** An application in the candidate's own list, with the job it belongs to. */
export interface CandidateApplication extends Application {
  jobTitle: string;
  jobCompanyName: string;
  jobStatus: JobStatus;
}

/** An application in an employer's applicant list, with the applicant's email address. */
export interface JobApplicant extends Application {
  candidateEmail: string;
}

export interface ApplicationPage<Item> {
  items: Item[];
  page: number;
  pageSize: number;
  total: number;
}

/** What a candidate submits. */
export interface ApplicationInput {
  coverLetter: string;
  resumeUrl: string | null;
}
