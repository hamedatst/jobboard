import { formatDateTime, formatShortDate } from "../utils/date";

interface FormattedTimeProps {
  isoString: string;
  format?: "datetime" | "date";
}

export function FormattedTime({ isoString, format = "datetime" }: FormattedTimeProps) {
  const formatted = format === "date" ? formatShortDate(isoString) : formatDateTime(isoString);
  return <time dateTime={isoString}>{formatted}</time>;
}
