/** One page of a paginated list; `total` counts all matching records. */
export interface Page<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}
