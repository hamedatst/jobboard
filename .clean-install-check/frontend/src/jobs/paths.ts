/** Largest identifier the API accepts (PostgreSQL INTEGER). */
const MAX_JOB_ID = 2_147_483_647;

/** The job identifier in a URL segment, or `null` if it cannot identify a job. */
export function parseJobId(segment: string | undefined): number | null {
  if (segment === undefined || !/^[1-9]\d{0,9}$/.test(segment)) {
    return null;
  }
  const id = Number(segment);
  return id <= MAX_JOB_ID ? id : null;
}

export function jobPath(id: number): string {
  return `/jobs/${String(id)}`;
}

export function editJobPath(id: number): string {
  return `/employer/jobs/${String(id)}/edit`;
}

export const EMPLOYER_JOBS_PATH = '/employer/jobs';
export const NEW_JOB_PATH = '/employer/jobs/new';
