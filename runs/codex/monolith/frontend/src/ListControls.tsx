import { ChevronLeft, ChevronRight, RefreshCw, TriangleAlert } from "lucide-react";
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
  if (pages <= 1 && data.page === 1) return null;
  return (
    <nav className="pagination" aria-label={label}>
      {data.page > pages ? (
        <a href={pageLink(path, filters, 1)}>Return to the first page</a>
      ) : (
        <>
          {data.page > 1 && (
            <a href={pageLink(path, filters, data.page - 1)}>
              <ChevronLeft size={17} aria-hidden="true" />
              Previous
            </a>
          )}
          <span aria-current="page">
            Page {data.page} of {pages}
          </span>
          {data.page < pages && (
            <a href={pageLink(path, filters, data.page + 1)}>
              Next
              <ChevronRight size={17} aria-hidden="true" />
            </a>
          )}
        </>
      )}
    </nav>
  );
}

export function LoadError({
  error,
  retry,
  heading,
}: {
  error: ApiError;
  retry: () => void;
  heading?: string;
}) {
  return (
    <div className="empty">
      <TriangleAlert className="access-icon" size={36} aria-hidden="true" />
      {heading && <h1>{heading}</h1>}
      <p role="alert">{error.message}</p>
      {error.status !== 404 && error.status !== 403 && (
        <button type="button" onClick={retry}>
          <RefreshCw size={17} aria-hidden="true" />
          Try again
        </button>
      )}
    </div>
  );
}
