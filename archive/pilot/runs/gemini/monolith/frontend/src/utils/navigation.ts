/**
 * Returns a same-origin internal path for post-authentication redirects,
 * falling back to `/account` when omitted or unsafe.
 */
export function getSafeRedirectTarget(
  rawFrom: string | undefined,
  fallback = "/account",
): string {
  if (!rawFrom || !rawFrom.startsWith("/") || rawFrom.startsWith("//")) {
    return fallback;
  }
  return rawFrom;
}

/**
 * Parses a positive 1-based page number from query parameters.
 */
export function parsePositivePage(rawPage: string | null): number {
  if (!rawPage) {
    return 1;
  }
  const parsed = Number.parseInt(rawPage, 10);
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : 1;
}
