import type { Page } from '../types/pagination';
import { isRecord } from '../utils/isRecord';

/** Whether `value` is one of the allowed string `options`. */
export function isOneOf<T extends string>(options: readonly T[], value: unknown): value is T {
  return options.includes(value as T);
}

/** An ISO 8601 timestamp the browser can parse. */
export function isTimestamp(value: unknown): value is string {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value));
}

/**
 * Parses a list response (`items`, `page`, `page_size`, `total`); `null` when the response or
 * any item does not have the expected shape.
 */
export function parsePage<T>(
  value: unknown,
  parseItem: (item: unknown) => T | null,
): Page<T> | null {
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
