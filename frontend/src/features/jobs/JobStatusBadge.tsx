import { StatusBadge } from '../../components/ui/StatusBadge';
import { LockIcon } from '../../components/ui/icons';
import type { JobStatus } from '../../types/jobs';

/** "Published" or "Closed", with an icon and colour as well as the text. */
export function JobStatusBadge({ status }: { status: JobStatus }) {
  return status === 'Published' ? (
    <StatusBadge tone="positive" label="Published" />
  ) : (
    <StatusBadge tone="neutral" label="Closed" icon={LockIcon} />
  );
}
