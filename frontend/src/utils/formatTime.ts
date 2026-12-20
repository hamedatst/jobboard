const timeFormatter = new Intl.DateTimeFormat(undefined, { timeStyle: 'medium' });

/** Formats a timestamp as a localized time of day, e.g. "14:05:09". */
export function formatTime(date: Date): string {
  return timeFormatter.format(date);
}
