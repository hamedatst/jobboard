const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

export function CalendarDate({ value }: { value: string }) {
  return <time dateTime={value}>{dateFormat.format(new Date(value))}</time>;
}
