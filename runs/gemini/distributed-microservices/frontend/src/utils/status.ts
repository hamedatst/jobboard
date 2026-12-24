import type { BadgeVariant } from '../components/ui/Badge';
import type { ApplicationStatus } from '../types/applications';
import type { HealthState } from '../types/health';
import type { JobStatus } from '../types/jobs';

export interface StatusBadgeDescriptor {
  variant: BadgeVariant;
  label: string;
}

export function jobStatusBadge(status: JobStatus): StatusBadgeDescriptor {
  return status === 'Published'
    ? { variant: 'success', label: 'Published' }
    : { variant: 'neutral', label: 'Closed' };
}

export function applicationStatusBadge(status: ApplicationStatus): StatusBadgeDescriptor {
  if (status === 'Reviewed') {
    return { variant: 'success', label: 'Reviewed' };
  }
  if (status === 'Rejected') {
    return { variant: 'error', label: 'Rejected' };
  }
  return { variant: 'neutral', label: 'Submitted' };
}

export function healthStateBadge(state: HealthState): StatusBadgeDescriptor {
  if (state === 'ok') {
    return { variant: 'success', label: 'Operational' };
  }
  if (state === 'degraded') {
    return { variant: 'warning', label: 'Degraded' };
  }
  return { variant: 'error', label: 'Unavailable' };
}
