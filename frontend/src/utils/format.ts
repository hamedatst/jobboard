/** Locale-aware formatting of values shown in the interface (English UI). */

const LOCALE = 'en-US';

const dateFormat = new Intl.DateTimeFormat(LOCALE, { dateStyle: 'medium' });
const numberFormat = new Intl.NumberFormat(LOCALE);

/** A calendar date such as "Dec 24, 2026" from an ISO 8601 timestamp. */
export function formatDate(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  return Number.isNaN(date.getTime()) ? '' : dateFormat.format(date);
}

/** True if two ISO 8601 timestamps are shown as different calendar dates. */
export function onDifferentDates(first: string, second: string): boolean {
  return formatDate(first) !== formatDate(second);
}

/** A number with thousands separators, e.g. "5,000". */
export function formatNumber(value: number): string {
  return numberFormat.format(value);
}

/** A count with its noun, e.g. "1 job" or "12 jobs". */
export function formatCount(count: number, singular: string, plural = `${singular}s`): string {
  return `${formatNumber(count)} ${count === 1 ? singular : plural}`;
}
