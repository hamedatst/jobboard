import { StatusBadge, type StatusTone } from '../../components/ui/StatusBadge';
import { ClockIcon, EyeIcon, XCircleIcon } from '../../components/ui/icons';
import type { ApplicationStatus } from '../../types/applications';

const APPEARANCE = {
  Submitted: { tone: 'neutral', icon: ClockIcon },
  Reviewed: { tone: 'info', icon: EyeIcon },
  Rejected: { tone: 'negative', icon: XCircleIcon },
} satisfies Record<ApplicationStatus, { tone: StatusTone; icon: typeof ClockIcon }>;

/** An application's status as text with a distinct icon and colour. */
export function ApplicationStatusBadge({ status }: { status: ApplicationStatus }) {
  const { tone, icon } = APPEARANCE[status];
  return <StatusBadge tone={tone} label={status} icon={icon} />;
}
