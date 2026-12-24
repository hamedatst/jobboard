import type { JobStatus } from '../../types/job';
import { StatusBadge, type StatusTone } from '../ui/StatusBadge';

const TONES: Readonly<Record<JobStatus, StatusTone>> = {
  Published: 'success',
  Closed: 'neutral',
};

interface JobStatusBadgeProps {
  status: JobStatus;
  className?: string;
}

/** The status of a job as a badge; the text carries the meaning, not the color. */
export function JobStatusBadge({ status, className }: JobStatusBadgeProps) {
  return (
    <StatusBadge tone={TONES[status]} className={className}>
      {status}
    </StatusBadge>
  );
}
