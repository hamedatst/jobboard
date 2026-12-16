const LAST_JOBS_URL_KEY = "jobboard_last_jobs_url";

export function isSafeInternalPath(value: unknown): value is string {
  return typeof value === "string" && value.startsWith("/") && !value.startsWith("//");
}

export function getSafeRedirectTarget(from: unknown, fallback = "/account"): string {
  if (isSafeInternalPath(from) && from !== "/login" && from !== "/register") {
    return from;
  }
  return fallback;
}

export function saveLastJobsSearchUrl(url: string): void {
  if (!isSafeInternalPath(url)) {
    return;
  }
  try {
    window.sessionStorage.setItem(LAST_JOBS_URL_KEY, url);
  } catch {
    // Ignore storage failures in restricted browsing contexts.
  }
}

export function getLastJobsSearchUrl(): string {
  try {
    const stored = window.sessionStorage.getItem(LAST_JOBS_URL_KEY);
    if (isSafeInternalPath(stored)) {
      return stored;
    }
  } catch {
    // Ignore storage failures in restricted browsing contexts.
  }
  return "/";
}
