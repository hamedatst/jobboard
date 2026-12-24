import { formatDate } from '../../utils/dateFormat';

/** A timestamp shown as a localized date, with the exact value in `dateTime`. */
export function FormattedDate({ value }: { value: string }) {
  return <time dateTime={value}>{formatDate(new Date(value))}</time>;
}
