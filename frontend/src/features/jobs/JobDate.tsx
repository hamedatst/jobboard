import { formatDate } from '../../utils/formatTime';

/** A job timestamp shown as a localized date, with the exact value in `dateTime`. */
export function JobDate({ value }: { value: string }) {
  return <time dateTime={value}>{formatDate(new Date(value))}</time>;
}
