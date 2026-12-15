export const WORK_MODES = ['Remote', 'Hybrid', 'On-site'] as const;
export const EMPLOYMENT_TYPES = ['Full-time', 'Part-time', 'Internship'] as const;
export const JOB_STATUSES = ['Published', 'Closed'] as const;

export type WorkMode = (typeof WORK_MODES)[number];
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];
export type JobStatus = (typeof JOB_STATUSES)[number];

export interface Job {
  id: number;
  employerId: number;
  title: string;
  companyName: string;
  description: string;
  location: string;
  workMode: WorkMode;
  employmentType: EmploymentType;
  status: JobStatus;
  createdAt: string;
  updatedAt: string;
}

/** One page of a list endpoint. */
export interface JobPage {
  items: Job[];
  page: number;
  pageSize: number;
  total: number;
}

/** The fields an employer fills in to publish or edit a job. */
export interface JobInput {
  title: string;
  companyName: string;
  description: string;
  location: string;
  workMode: WorkMode;
  employmentType: EmploymentType;
}

/** Public search criteria; empty or missing values do not filter. */
export interface JobSearch {
  query: string;
  location: string;
  workMode: WorkMode | null;
  employmentType: EmploymentType | null;
  page: number;
}
