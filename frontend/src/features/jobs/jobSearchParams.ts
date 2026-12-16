import { isOneOf } from '../../lib/guards';
import { readPageNumber } from '../../lib/pagination';
import {
  EMPLOYMENT_TYPES,
  WORK_MODES,
  type EmploymentType,
  type JobSearch,
  type WorkMode,
} from '../../types/jobs';

/*
 * The search lives in the page URL (`/jobs?q=…&location=…&work_mode=…&employment_type=…&page=…`)
 * so results can be bookmarked, shared, and restored with the browser's back button.
 */

export const EMPTY_SEARCH: JobSearch = {
  query: '',
  location: '',
  workMode: null,
  employmentType: null,
  page: 1,
};

/** The work mode named by `value`, or `null` (no filter) for anything else. */
export function parseWorkMode(value: string | null): WorkMode | null {
  return isOneOf(WORK_MODES, value) ? value : null;
}

/** The employment type named by `value`, or `null` (no filter) for anything else. */
export function parseEmploymentType(value: string | null): EmploymentType | null {
  return isOneOf(EMPLOYMENT_TYPES, value) ? value : null;
}

/** Reads the search from URL parameters, ignoring values the API would reject. */
export function readJobSearch(params: URLSearchParams): JobSearch {
  return {
    query: params.get('q') ?? '',
    location: params.get('location') ?? '',
    workMode: parseWorkMode(params.get('work_mode')),
    employmentType: parseEmploymentType(params.get('employment_type')),
    page: readPageNumber(params.get('page')),
  };
}

/** URL parameters for a search; empty filters and the first page are left out. */
export function jobSearchToParams(search: JobSearch): URLSearchParams {
  const params = new URLSearchParams();
  const query = search.query.trim();
  const location = search.location.trim();
  if (query) params.set('q', query);
  if (location) params.set('location', location);
  if (search.workMode) params.set('work_mode', search.workMode);
  if (search.employmentType) params.set('employment_type', search.employmentType);
  if (search.page > 1) params.set('page', String(search.page));
  return params;
}

export function hasActiveFilters(search: JobSearch): boolean {
  return (
    search.query.trim() !== '' ||
    search.location.trim() !== '' ||
    search.workMode !== null ||
    search.employmentType !== null
  );
}

/** Parses a job id from the URL; anything but a positive whole number is not a job. */
export function parseJobId(value: string | undefined): number | null {
  if (value === undefined || !/^[1-9]\d{0,9}$/.test(value)) {
    return null;
  }
  const id = Number(value);
  return id <= 2_147_483_647 ? id : null;
}
