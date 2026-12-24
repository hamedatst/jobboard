import type { ApplicationStatus } from '../../types/application';
import { StatusBadge, type StatusTone } from '../ui/StatusBadge';

const TONES: Readonly<Record<ApplicationStatus, StatusTone>> = {
  Submitted: 'neutral',
  Reviewed: 'info',
  Rejected: 'danger',
};

interface ApplicationStatusBadgeProps {
  status: ApplicationStatus;
  className?: string;
}

/** The status of an application as a badge; the text carries the meaning, not the color. */
export function ApplicationStatusBadge({ status, className }: ApplicationStatusBadgeProps) {
  return (
    <StatusBadge tone={TONES[status]} label="Application status" className={className}>
      {status}
    </StatusBadge>
  );
}
