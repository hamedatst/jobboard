import { pathWithQuery, withPageParam } from '../navigation/pageParam';

/** The candidate's applications dashboard. */
export const MY_APPLICATIONS_PATH = '/applications';

/** The list of applicants of an employer's job. */
export function jobApplicantsPath(jobId: number): string {
  return `/employer/jobs/${String(jobId)}/applications`;
}

/** Page `page` of the applicants of `jobId`, e.g. `/employer/jobs/3/applications?page=2`. */
export function jobApplicantsPagePath(jobId: number, page: number): string {
  return pathWithQuery(jobApplicantsPath(jobId), withPageParam(new URLSearchParams(), page));
}

/** True for the path of an applicants list, with or without a query. */
export function isJobApplicantsPath(path: string): boolean {
  return /^\/employer\/jobs\/\d+\/applications(?:\?|$)/.test(path);
}
