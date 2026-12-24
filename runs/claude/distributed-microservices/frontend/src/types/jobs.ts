import { isOneOf } from '../utils/isOneOf';

/** Job types exchanged with `/api/jobs` and `/api/employer/jobs` (README "Job postings"). */
export const WORK_MODES = ['Remote', 'Hybrid', 'On-site'] as const;
export type WorkMode = (typeof WORK_MODES)[number];

export const EMPLOYMENT_TYPES = ['Full-time', 'Part-time', 'Internship'] as const;
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];

export const JOB_STATUSES = ['Published', 'Closed'] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export function isWorkMode(value: unknown): value is WorkMode {
  return isOneOf(WORK_MODES, value);
}

export function isEmploymentType(value: unknown): value is EmploymentType {
  return isOneOf(EMPLOYMENT_TYPES, value);
}

/** The six descriptive fields an employer provides. */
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
  /** ISO 8601 timestamps with timezone. */
  createdAt: string;
  updatedAt: string;
}

/** Fields accepted by a job update; omitted fields keep their value. */
export type JobChanges = Partial<JobDetails & { status: JobStatus }>;

/** Public search criteria; `null` and empty strings mean "no filter". */
export interface JobSearch {
  query: string;
  location: string;
  workMode: WorkMode | null;
  employmentType: EmploymentType | null;
  page: number;
}
