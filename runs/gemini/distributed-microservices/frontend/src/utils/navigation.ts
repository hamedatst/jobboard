export const LAST_JOBS_LIST_URL_KEY = 'jobboard_last_jobs_list_url';

export function saveLastJobsListUrl(url: string): void {
  try {
    window.sessionStorage.setItem(LAST_JOBS_LIST_URL_KEY, url);
  } catch {
    // Ignore storage unavailability in restricted environments.
  }
}

export function resolveBackToListingsUrl(stateReturnTo?: string): string {
  if (stateReturnTo && stateReturnTo.startsWith('/')) {
    return stateReturnTo;
  }
  try {
    const stored = window.sessionStorage.getItem(LAST_JOBS_LIST_URL_KEY);
    if (stored && stored.startsWith('/')) {
      return stored;
    }
  } catch {
    // Ignore storage unavailability in restricted environments.
  }
  return '/';
}
