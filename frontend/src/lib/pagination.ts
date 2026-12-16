import type { To } from 'react-router';

/** A positive whole page number from the URL, or 1 for anything else. */
export function readPageNumber(value: string | null): number {
  if (value === null || !/^\d{1,6}$/.test(value)) {
    return 1;
  }
  return Math.max(1, Number(value));
}

/** The number of pages needed for `total` items. */
export function pageCount(total: number, pageSize: number): number {
  return Math.ceil(total / pageSize);
}

/** Link to a page of a list whose only URL parameter is `page` (left out for page 1). */
export function pageOnlyLink(page: number): To {
  return { search: page > 1 ? `?page=${String(page)}` : '' };
}
