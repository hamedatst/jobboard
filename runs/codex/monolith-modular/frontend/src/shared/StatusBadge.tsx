import type { Status } from '../applications/api';
import type { JobStatus } from '../jobs/api';

export function StatusBadge({ value }: { value: Status | JobStatus }) {
  return <span className="job-status" data-status={value}>{value}</span>;
}
