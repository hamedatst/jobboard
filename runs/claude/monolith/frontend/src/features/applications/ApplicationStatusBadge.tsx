import { StatusBadge } from '../../components/ui/StatusBadge';
import type { ApplicationStatus } from '../../types/applications';
import { APPLICATION_STATUS_TONES } from './applicationStatus';

/** The status of an application, labelled for screen readers ("Application status: …"). */
export function ApplicationStatusBadge({ status }: { status: ApplicationStatus }) {
  return (
    <p>
      <span className="visually-hidden">Application status: </span>
      <StatusBadge tone={APPLICATION_STATUS_TONES[status]} label={status} />
    </p>
  );
}
