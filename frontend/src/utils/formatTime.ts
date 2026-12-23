const timeFormatter = new Intl.DateTimeFormat(undefined, { timeStyle: 'medium' });

/** Formats a timestamp as a localized time of day, e.g. "14:05:09". */
export function formatTime(date: Date): string {
  return timeFormatter.format(date);
}

const dateTimeFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

/** Formats a timestamp as a localized date and time, e.g. "4 May 2026, 14:05". */
export function formatDateTime(date: Date): string {
  return dateTimeFormatter.format(date);
}

const dateFormatter = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

/** Formats a timestamp as a localized date, e.g. "4 May 2026". */
export function formatDate(date: Date): string {
  return dateFormatter.format(date);
}
