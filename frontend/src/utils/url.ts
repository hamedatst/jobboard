const HTTP_PREFIX = /^https?:\/\//i;
const WHITESPACE = /\s/;

/**
 * True for an absolute web address such as `https://example.com/cv.pdf`.
 * The explicit `http://` or `https://` prefix is required, so that the
 * address is never resolved relative to the current page when used as a
 * link, and other schemes (e.g. `javascript:`) are refused.
 */
export function isHttpUrl(value: string): boolean {
  if (!HTTP_PREFIX.test(value) || WHITESPACE.test(value)) {
    return false;
  }
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname !== '';
  } catch {
    return false;
  }
}
