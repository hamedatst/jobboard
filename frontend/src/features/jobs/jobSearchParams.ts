import { isEmploymentType, isWorkMode } from '../../api/jobsApi';
import type { JobSearch } from '../../types/jobs';
import { parsePageParam } from '../../utils/pagination';

/** The search shown when no criteria are given: all published jobs, first page. */
export const EMPTY_SEARCH: JobSearch = {
  query: '',
  location: '',
  workMode: null,
  employmentType: null,
  page: 1,
};

/** Longest keyword or location the API accepts (characters). */
export const MAX_FILTER_LENGTH = 200;

/** Trimmed text, shortened to the length the API accepts. */
function filterText(value: string | null): string {
  return Array.from(value?.trim() ?? '')
    .slice(0, MAX_FILTER_LENGTH)
    .join('')
    .trim();
}

/**
 * Reads search criteria from the page URL, which uses the API's parameter names
 * (`q`, `location`, `work_mode`, `employment_type`, `page`). Unknown or invalid values are
 * ignored and over-long text is shortened, so a hand-edited URL does not produce a request the
 * API rejects.
 */
export function readJobSearch(params: URLSearchParams): JobSearch {
  const workMode = params.get('work_mode');
  const employmentType = params.get('employment_type');
  return {
    query: filterText(params.get('q')),
    location: filterText(params.get('location')),
    workMode: isWorkMode(workMode) ? workMode : null,
    employmentType: isEmploymentType(employmentType) ? employmentType : null,
    page: parsePageParam(params.get('page')),
  };
}

/** Whether any keyword or filter narrows the results. */
export function hasCriteria({ query, location, workMode, employmentType }: JobSearch): boolean {
  return query !== '' || location !== '' || workMode !== null || employmentType !== null;
}
