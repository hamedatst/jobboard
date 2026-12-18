import type { Status } from '../applications/api'
import type { Job } from '../jobs/api'

export function StatusLabel({ status }: { status: Status | Job['status'] }) {
  return <span className={`review-status ${status.toLowerCase()}`}>{status}</span>
}

const formatter = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
})

export function RecordDate({ value }: { value: string }) {
  return <time dateTime={value}>{formatter.format(new Date(value))}</time>
}
