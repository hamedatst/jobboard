/*
 * Router state passed between job pages. It is read defensively because `location.state`
 * is untyped and survives reloads through the browser history.
 */

export interface JobDetailsState {
  /** The search (`?…`) of the result list the job was opened from. */
  returnSearch?: string;
}

export interface EmployerJobsNotice {
  kind: 'created' | 'updated';
  jobTitle: string;
}

export interface EmployerJobsState {
  notice?: EmployerJobsNotice;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** The job list search to return to; only a query string is accepted, never another URL. */
export function readReturnSearch(state: unknown): string {
  if (isRecord(state) && typeof state.returnSearch === 'string') {
    const search = state.returnSearch;
    if (search === '' || (search.startsWith('?') && !search.includes('#'))) {
      return search;
    }
  }
  return '';
}

export function readEmployerJobsNotice(state: unknown): EmployerJobsNotice | null {
  if (!isRecord(state) || !isRecord(state.notice)) {
    return null;
  }
  const { kind, jobTitle } = state.notice;
  if ((kind === 'created' || kind === 'updated') && typeof jobTitle === 'string') {
    return { kind, jobTitle };
  }
  return null;
}
