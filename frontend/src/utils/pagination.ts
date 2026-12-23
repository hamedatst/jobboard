/** Largest page number the API accepts. */
export const MAX_PAGE = 2_147_483_647;

/** Reads a `?page=` value: a positive whole number, otherwise the first page. */
export function parsePageParam(value: string | null): number {
  if (value === null || !/^\d{1,10}$/.test(value)) {
    return 1;
  }
  const page = Number(value);
  return page >= 1 && page <= MAX_PAGE ? page : 1;
}

/** Number of pages needed for `total` records (at least one). */
export function pageCount(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(total / pageSize));
}

export type PaginationItem = number | 'gap';

/** Up to this many pages, every page number is shown. */
const SHOW_ALL_PAGES_UP_TO = 7;

/**
 * Page numbers to offer: the first and last pages, and the current page with its neighbours.
 * Runs of skipped pages become a `'gap'`; a gap never hides just one page.
 */
export function paginationItems(current: number, count: number): PaginationItem[] {
  if (count <= SHOW_ALL_PAGES_UP_TO) {
    return Array.from({ length: count }, (_, index) => index + 1);
  }
  const pages = new Set([1, count, current - 1, current, current + 1]);
  const sorted = [...pages].filter((page) => page >= 1 && page <= count).sort((a, b) => a - b);
  const items: PaginationItem[] = [];
  let previous = 0;
  for (const page of sorted) {
    if (page - previous === 2) {
      items.push(previous + 1);
    } else if (page - previous > 2) {
      items.push('gap');
    }
    items.push(page);
    previous = page;
  }
  return items;
}

/** The 1-based positions of the records shown on a page, e.g. 11–20 of 23. */
export function pageRange(
  page: number,
  pageSize: number,
  itemCount: number,
): { first: number; last: number } {
  const first = (page - 1) * pageSize + 1;
  return { first, last: first + itemCount - 1 };
}

/** Status line of a list page, e.g. "3 job postings." or "Showing 11–20 of 23 applicants." */
export function listSummary(
  {
    items,
    page,
    pageSize,
    total,
  }: { items: readonly unknown[]; page: number; pageSize: number; total: number },
  singular: string,
  plural: string,
): string {
  const noun = total === 1 ? singular : plural;
  if (items.length === 0 || items.length === total) {
    return `${total} ${noun}.`;
  }
  const { first, last } = pageRange(page, pageSize, items.length);
  return `Showing ${first}–${last} of ${total} ${noun}.`;
}
