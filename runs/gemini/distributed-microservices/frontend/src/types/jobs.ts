export type WorkMode = 'Remote' | 'Hybrid' | 'On-site';
export type EmploymentType = 'Full-time' | 'Part-time' | 'Internship';
export type JobStatus = 'Published' | 'Closed';

export const WORK_MODES: readonly WorkMode[] = ['Remote', 'Hybrid', 'On-site'] as const;
export const EMPLOYMENT_TYPES: readonly EmploymentType[] = [
  'Full-time',
  'Part-time',
  'Internship',
] as const;
export const JOB_STATUSES: readonly JobStatus[] = ['Published', 'Closed'] as const;

export interface Job {
  id: string;
  employer_id: string;
  title: string;
  company_name: string;
  description: string;
  location: string;
  work_mode: WorkMode;
  employment_type: EmploymentType;
  status: JobStatus;
  created_at: string;
  updated_at: string;
}

export interface JobListResponse {
  items: Job[];
  page: number;
  page_size: number;
  total: number;
}

export interface JobSearchParams {
  q?: string;
  location?: string;
  work_mode?: WorkMode | '';
  employment_type?: EmploymentType | '';
  page?: number;
  page_size?: number;
}

export interface JobCreatePayload {
  title: string;
  company_name: string;
  description: string;
  location: string;
  work_mode: WorkMode;
  employment_type: EmploymentType;
}

export interface JobUpdatePayload {
  title?: string;
  company_name?: string;
  description?: string;
  location?: string;
  work_mode?: WorkMode;
  employment_type?: EmploymentType;
  status?: JobStatus;
}
