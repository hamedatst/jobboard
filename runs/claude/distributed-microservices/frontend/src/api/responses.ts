import type { Page } from '../types/pagination';
import { isRecord } from '../utils/isRecord';
import { ApiError, type ApiResponse, SERVER_ERROR_MESSAGE, invalidFieldsOf } from './httpClient';

/** An ISO 8601 timestamp the browser can parse. */
export function isTimestamp(value: unknown): value is string {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value));
}

/** The `?page=n` query of a list endpoint; the first page is the default and is left out. */
export function pageQuery(page: number): string {
  return page > 1 ? `?page=${page}` : '';
}

/**
 * Parses a list response (`items`, `page`, `page_size`, `total`); `null` when the response or
 * any item does not have the expected shape.
 */
function parsePage<T>(value: unknown, parseItem: (item: unknown) => T | null): Page<T> | null {
  if (
    !isRecord(value) ||
    !Array.isArray(value.items) ||
    typeof value.page !== 'number' ||
    typeof value.page_size !== 'number' ||
    typeof value.total !== 'number'
  ) {
    return null;
  }
  const items: T[] = [];
  for (const item of value.items) {
    const parsed = parseItem(item);
    if (parsed === null) {
      return null;
    }
    items.push(parsed);
  }
  return { items, page: value.page, pageSize: value.page_size, total: value.total };
}

/** The parsed body of a successful response; an unexpected shape is a server error. */
export function expectItem<T>(response: ApiResponse, parse: (value: unknown) => T | null): T {
  const item = parse(response.body);
  if (item === null) {
    throw new ApiError(SERVER_ERROR_MESSAGE, response.status);
  }
  return item;
}

/** The parsed page of a list response; other statuses are mapped by `failure`. */
export function expectPage<T>(
  response: ApiResponse,
  parseItem: (value: unknown) => T | null,
  failure: (response: ApiResponse) => ApiError,
): Page<T> {
  if (response.status !== 200) {
    throw failure(response);
  }
  const page = parsePage(response.body, parseItem);
  if (!page) {
    throw new ApiError(SERVER_ERROR_MESSAGE, response.status);
  }
  return page;
}

/** The fields a validation error (HTTP 422) names, as the frontend calls them. */
export function invalidFormFields<Field extends string>(
  body: unknown,
  fieldNames: Readonly<Record<string, Field>>,
): Field[] {
  return invalidFieldsOf(body).flatMap((field) => {
    const name = fieldNames[field];
    return name ? [name] : [];
  });
}

/** The `detail` text of an error response, if any. */
export function errorDetail(body: unknown): unknown {
  return isRecord(body) ? body.detail : undefined;
}
