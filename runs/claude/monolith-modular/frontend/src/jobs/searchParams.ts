import { jobFilterParams } from '../api/jobs';
import { pathWithQuery, readPageParam, withPageParam } from '../navigation/pageParam';
import { EMPLOYMENT_TYPES, WORK_MODES, type JobSearchFilters } from '../types/job';
import { truncate } from '../utils/text';

/**
 * The public job search is described by the URL of the search page, e.g.
 * `/jobs?q=python&work_mode=Remote&page=2`, so that searches can be shared,
 * bookmarked and navigated with the browser's back and forward buttons. The
 * parameter names are those of the API.
 */

export const JOB_SEARCH_PATH = '/jobs';

/** Longest search text accepted by the API. */
export const SEARCH_TEXT_MAX_LENGTH = 200;

export const NO_FILTERS: JobSearchFilters = {
  q: '',
  location: '',
  workMode: null,
  employmentType: null,
};

export interface JobSearch {
  filters: JobSearchFilters;
  page: number;
}

function readText(params: URLSearchParams, name: string): string {
  return truncate((params.get(name) ?? '').trim(), SEARCH_TEXT_MAX_LENGTH).trim();
}

function readOption<T extends string>(
  params: URLSearchParams,
  name: string,
  allowed: readonly T[],
): T | null {
  const value = params.get(name);
  return allowed.find((option) => option === value) ?? null;
}

/** The search in a URL's query; unknown and invalid values are ignored. */
export function readJobSearch(params: URLSearchParams): JobSearch {
  return {
    filters: {
      q: readText(params, 'q'),
      location: readText(params, 'location'),
      workMode: readOption(params, 'work_mode', WORK_MODES),
      employmentType: readOption(params, 'employment_type', EMPLOYMENT_TYPES),
    },
    page: readPageParam(params),
  };
}

/** The canonical query of a search: only the filters that are set, and the page if not 1. */
export function jobSearchParams({ filters, page }: JobSearch): URLSearchParams {
  return withPageParam(jobFilterParams(filters), page);
}

/** The search page's path for a search, e.g. `/jobs?q=python&page=2`. */
export function jobSearchPath(search: JobSearch): string {
  return pathWithQuery(JOB_SEARCH_PATH, jobSearchParams(search));
}

export function hasActiveFilters(filters: JobSearchFilters): boolean {
  return jobFilterParams(filters).size > 0;
}
