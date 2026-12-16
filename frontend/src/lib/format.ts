/*
 * Formatting shared by all features. Numbers use English grouping ("5,000") to match the
 * interface language; dates follow the visitor's locale.
 */

const numberFormat = new Intl.NumberFormat('en');
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

/** A whole number with thousands separators, e.g. "1,000". */
export function formatNumber(value: number): string {
  return numberFormat.format(value);
}

/** A readable calendar date for an ISO timestamp from the API, or `''` if it is invalid. */
export function formatDate(timestamp: string): string {
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? '' : dateFormat.format(date);
}

/** Length in characters as the API counts them: Unicode code points, without outer spaces. */
export function characterCount(value: string): number {
  return Array.from(value.trim()).length;
}
