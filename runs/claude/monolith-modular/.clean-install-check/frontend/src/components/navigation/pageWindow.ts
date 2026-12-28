/** A page number, or a gap standing for skipped page numbers. */
export type PageItem = number | 'gap';

/**
 * The page numbers to offer for `current` of `totalPages`: the first and last
 * pages and the pages next to the current one, with gaps for the others, e.g.
 * `[1, 'gap', 4, 5, 6, 'gap', 20]`. A gap never replaces a single page.
 */
export function pageWindow(current: number, totalPages: number, siblings = 1): PageItem[] {
  const pages = new Set<number>([1, totalPages]);
  for (let page = current - siblings; page <= current + siblings; page += 1) {
    if (page >= 1 && page <= totalPages) {
      pages.add(page);
    }
  }
  const sorted = [...pages].sort((a, b) => a - b);

  const items: PageItem[] = [];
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

/** Number of pages needed for `total` records; at least 1. */
export function pageCount(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(total / pageSize));
}
