export type Page<T> = {
  items: T[];
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
};

export function Pagination({ result }: { result: Page<unknown> }) {
  function pageUrl(page: number) {
    const url = new URL(location.href);
    url.searchParams.set("page", String(page));
    return url.pathname + url.search;
  }
  if (result.total_pages < 2 && result.page === 1) return null;
  return <nav className="pagination" aria-label="Pagination">
    {result.page > 1 && <a href={pageUrl(Math.max(1, Math.min(result.page - 1, result.total_pages)))}>Previous</a>}
    {result.items.length > 0 && <span>Page {result.page} of {result.total_pages}</span>}
    {result.page < result.total_pages && <a href={pageUrl(result.page + 1)}>Next</a>}
  </nav>;
}
