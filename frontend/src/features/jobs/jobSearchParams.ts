import { type JobSearch, isEmploymentType, isWorkMode } from '../../types/jobs';
import { parsePageParam } from '../../utils/pagination';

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

/**
 * Document title of a search, so that browser history, tabs and screen readers tell searches
 * and result pages apart, e.g. "Search results for “analyst”, page 2". The first page of all
 * jobs is the home page and returns `undefined` (the site's own title).
 */
export function searchTitle(search: JobSearch): string | undefined {
  const pageSuffix = search.page > 1 ? `, page ${search.page}` : '';
  if (hasCriteria(search)) {
    const keywords = search.query ? ` for “${search.query}”` : '';
    return `Search results${keywords}${pageSuffix}`;
  }
  return pageSuffix ? `Latest jobs${pageSuffix}` : undefined;
}
