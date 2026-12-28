/** The `page` query parameter of paginated pages (e.g. `/jobs?page=2`). */

export const PAGE_PARAM = 'page';

/** Largest page number accepted from a URL; larger values are treated as invalid. */
const MAX_PAGE = 1_000_000;

/** The page number in `params`; 1 when it is missing or not a positive integer. */
export function readPageParam(params: URLSearchParams): number {
  const value = params.get(PAGE_PARAM) ?? '';
  if (!/^\d{1,7}$/.test(value)) {
    return 1;
  }
  const page = Number(value);
  return page >= 1 && page <= MAX_PAGE ? page : 1;
}

/** `params` with `page` set; page 1 is left out, as it is the default. */
export function withPageParam(params: URLSearchParams, page: number): URLSearchParams {
  const next = new URLSearchParams(params);
  if (page > 1) {
    next.set(PAGE_PARAM, String(page));
  } else {
    next.delete(PAGE_PARAM);
  }
  return next;
}

/** A path with an optional query string, e.g. `/jobs` or `/jobs?page=2`. */
export function pathWithQuery(pathname: string, params: URLSearchParams): string {
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}
