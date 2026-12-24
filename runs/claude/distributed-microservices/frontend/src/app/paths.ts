/**
 * The application's URLs, shared by the route table, links and redirects so a path is
 * defined once. This module has no dependencies and may be imported from anywhere.
 */

export const HOME_PATH = '/';
export const LOGIN_PATH = '/login';
export const REGISTER_PATH = '/register';
export const ACCOUNT_PATH = '/account';
export const STATUS_PATH = '/status';

/** The candidate's applications dashboard. */
export const MY_APPLICATIONS_PATH = '/applications';

/** The employer's job dashboard. */
export const EMPLOYER_JOBS_PATH = '/employer/jobs';
export const NEW_JOB_PATH = `${EMPLOYER_JOBS_PATH}/new`;

export function jobPath(id: number): string {
  return `/jobs/${id}`;
}

export function editJobPath(id: number): string {
  return `${EMPLOYER_JOBS_PATH}/${id}/edit`;
}

/** The applicants list of one of the employer's jobs. */
export function jobApplicantsPath(id: number): string {
  return `${EMPLOYER_JOBS_PATH}/${id}/applications`;
}
