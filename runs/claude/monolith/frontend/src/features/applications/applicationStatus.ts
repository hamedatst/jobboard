import type { StatusTone } from '../../components/ui/StatusBadge';
import type { ApplicationStatus } from '../../types/applications';

/** Badge tone per status; the text label always names the status as well. */
export const APPLICATION_STATUS_TONES: Record<ApplicationStatus, StatusTone> = {
  Submitted: 'info',
  Reviewed: 'success',
  Rejected: 'danger',
};

/** Action button labels for moving an application to a status. */
export const STATUS_ACTION_LABELS: Record<ApplicationStatus, string> = {
  Submitted: 'Move back to submitted',
  Reviewed: 'Mark as reviewed',
  Rejected: 'Reject',
};

/** Button style per target status: reviewing is the usual next step, rejecting a negative one. */
export const STATUS_ACTION_VARIANTS = {
  Submitted: 'secondary',
  Reviewed: 'primary',
  Rejected: 'danger',
} as const satisfies Record<ApplicationStatus, 'primary' | 'secondary' | 'danger'>;

/** Busy labels while the change is being saved. */
export const STATUS_PENDING_LABELS: Record<ApplicationStatus, string> = {
  Submitted: 'Moving back…',
  Reviewed: 'Marking as reviewed…',
  Rejected: 'Rejecting…',
};

/** Sentence for the confirmation after a change. */
export function statusConfirmation(email: string, status: ApplicationStatus): string {
  switch (status) {
    case 'Submitted':
      return `The application from ${email} is back to Submitted.`;
    case 'Reviewed':
      return `The application from ${email} is marked as reviewed.`;
    case 'Rejected':
      return `The application from ${email} is rejected.`;
  }
}
