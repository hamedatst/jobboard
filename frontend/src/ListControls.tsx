import type { ApiError, Page } from "./api";
import { pageLink } from "./jobs/model";

type PaginationProps = {
  data: Omit<Page<unknown>, "items">;
  label?: string;
  path: string;
  filters?: URLSearchParams;
};

export function Pagination({
  data,
  path,
  filters = new URLSearchParams(),
  label = "Job pages",
}: PaginationProps) {
  const pages = Math.max(1, Math.ceil(data.total / data.page_size));
  if (data.page > pages) return <a href={pageLink(path, filters, 1)}>Return to the first page</a>;
  if (pages <= 1) return null;
  return (
    <nav className="pagination" aria-label={label}>
      {data.page > 1 && <a href={pageLink(path, filters, data.page - 1)}>Previous</a>}
      <span>
        Page {data.page} of {pages}
      </span>
      {data.page < pages && <a href={pageLink(path, filters, data.page + 1)}>Next</a>}
    </nav>
  );
}

export function LoadError({ error, retry }: { error: ApiError; retry: () => void }) {
  return (
    <div className="empty">
      <p role="alert">{error.message}</p>
      {error.status !== 404 && error.status !== 403 && (
        <button type="button" onClick={retry}>
          Try again
        </button>
      )}
    </div>
  );
}
