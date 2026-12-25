import { isJobApplicantsPath, MY_APPLICATIONS_PATH } from '../applications/paths';
import { redirectTarget } from '../navigation/locationState';
import { EMPLOYER_JOBS_PATH } from './paths';
import { JOB_SEARCH_PATH } from './searchParams';

export interface BackLinkTarget {
  to: string;
  label: string;
}

/** True if `path` is the list at `listPath`, on any page. */
function isList(path: string, listPath: string): boolean {
  return path === listPath || path.startsWith(`${listPath}?`);
}

/**
 * Where the back link of a job page leads: the list the job was opened from
 * (`from` in the location state, e.g. the search results with their filters
 * and page), or the job search if the page was opened directly.
 */
export function jobPageBackLink(locationState: unknown): BackLinkTarget {
  const from = redirectTarget(locationState, '');
  if (isList(from, EMPLOYER_JOBS_PATH)) {
    return { to: from, label: 'Back to my jobs' };
  }
  if (isList(from, JOB_SEARCH_PATH)) {
    return { to: from, label: 'Back to search results' };
  }
  if (isList(from, MY_APPLICATIONS_PATH)) {
    return { to: from, label: 'Back to my applications' };
  }
  if (isJobApplicantsPath(from)) {
    return { to: from, label: 'Back to applicants' };
  }
  return { to: JOB_SEARCH_PATH, label: 'Browse all jobs' };
}
