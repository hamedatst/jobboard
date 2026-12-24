/** Job postings as exchanged with the API (see docs/SRS.md, "Job resources"). */

export const WORK_MODES = ['Remote', 'Hybrid', 'On-site'] as const;
export type WorkMode = (typeof WORK_MODES)[number];

export const EMPLOYMENT_TYPES = ['Full-time', 'Part-time', 'Internship'] as const;
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];

export const JOB_STATUSES = ['Published', 'Closed'] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

/** The descriptive fields an employer enters for a job. */
export interface JobDetails {
  title: string;
  companyName: string;
  description: string;
  location: string;
  workMode: WorkMode;
  employmentType: EmploymentType;
}

export interface Job extends JobDetails {
  id: number;
  employerId: number;
  status: JobStatus;
  /** ISO 8601 timestamps with time zone. */
  createdAt: string;
  updatedAt: string;
}

/** A partial update of a job: only the given fields change. */
export type JobChanges = Partial<JobDetails & { status: JobStatus }>;

/** Filters of the public job search; empty text and `null` mean "any". */
export interface JobSearchFilters {
  q: string;
  location: string;
  workMode: WorkMode | null;
  employmentType: EmploymentType | null;
}
