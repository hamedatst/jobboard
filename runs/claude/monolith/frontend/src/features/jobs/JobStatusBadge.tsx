import { StatusBadge } from '../../components/ui/StatusBadge';
import type { JobStatus } from '../../types/jobs';

/** "Published" or "Closed", with an icon and tone that reinforce the text. */
export function JobStatusBadge({ status }: { status: JobStatus }) {
  return <StatusBadge tone={status === 'Published' ? 'success' : 'neutral'} label={status} />;
}
