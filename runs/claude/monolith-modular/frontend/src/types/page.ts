/** One page of a paginated API list (see docs/SRS.md, "Search and pagination"). */
export interface Page<T> {
  items: T[];
  /** Current page number, starting at 1. */
  page: number;
  pageSize: number;
  /** Number of matching records on all pages. */
  total: number;
}

/** Records per page used by the frontend; also the API default. */
export const PAGE_SIZE = 10;
