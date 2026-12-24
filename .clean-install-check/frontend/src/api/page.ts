import type { Page } from '../types/page';
import { asObject, DecodeError, readNumber } from './decode';

/** Decodes a paginated list response, decoding each item with `decodeItem`. */
export function decodePage<T>(data: unknown, decodeItem: (item: unknown) => T): Page<T> {
  const object = asObject(data);
  const { items } = object;
  if (!Array.isArray(items)) {
    throw new DecodeError('Expected "items" to be an array.');
  }
  return {
    items: items.map(decodeItem),
    page: readNumber(object, 'page'),
    pageSize: readNumber(object, 'page_size'),
    total: readNumber(object, 'total'),
  };
}

/** Query parameters selecting a page, e.g. `page=2&page_size=10`. */
export function pageParams(page: number, pageSize: number): URLSearchParams {
  return new URLSearchParams({ page: String(page), page_size: String(pageSize) });
}
